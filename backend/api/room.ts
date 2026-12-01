import type { VercelRequest, VercelResponse } from '@vercel/node'
import { neon } from '@neondatabase/serverless'
import { checkRateLimit, clientIp } from '../lib/rate-limit.js'
import {
  attendeeTokenFrom,
  cleanText,
  hashAttendeeToken,
  isRoomLive,
  isUuid,
  makeAttendeeToken,
  MAX_DISPLAY_NAME,
  MAX_ROOM_MEMBERS,
  normalizeRoomCode,
  sweepClosedRooms,
} from '../lib/rooms.js'

const sql = neon(process.env.DATABASE_URL ?? '')

// An attendee's side of a training room. No account needed: joining with
// the room code and a display name returns an attendee token, which is
// what every later call sends (Authorization: Bearer room_...).
//
//   POST /api/room { action: 'join', code, name }  -> 201 { token, ...state }
//   GET  /api/room                                  -> state (also marks them present)
//   POST /api/room { action: 'run', promptId }      -> 204 (counts "used by")
//   POST /api/room { action: 'leave' }              -> 204
//
// Only the display name is stored about an attendee -- never an email,
// even for someone signed in to the extension.

interface MemberRow {
  member_id: string
  display_name: string
  room_id: string
  code: string
  name: string
  expires_at: string
  ended_at: string | null
}

function tooMany(res: VercelResponse, retryAfter: number, message = 'Too many requests. Try again in a moment.'): void {
  res.setHeader('Retry-After', String(retryAfter))
  res.status(429).json({ error: message })
}

async function stateFor(member: MemberRow): Promise<Record<string, unknown>> {
  const prompts = (await sql`
    SELECT p.id, p.name, p.prompt_text, p.type, p.sent_at,
           EXISTS (SELECT 1 FROM room_prompt_runs r WHERE r.prompt_id = p.id AND r.member_id = ${member.member_id}) AS used
    FROM room_prompts p WHERE p.room_id = ${member.room_id} ORDER BY p.sent_at
  `) as { id: string; name: string; prompt_text: string; type: string; sent_at: string; used: boolean }[]
  return {
    room: { code: member.code, name: member.name, live: isRoomLive(member), expiresAt: member.expires_at },
    you: { id: member.member_id, name: member.display_name },
    prompts: prompts.map((p) => ({
      id: p.id,
      name: p.name,
      promptText: p.prompt_text,
      type: p.type,
      sentAt: p.sent_at,
      used: p.used,
    })),
  }
}

async function join(req: VercelRequest, res: VercelResponse): Promise<void> {
  // By IP: a whole training room often shares one office address, so this
  // allows a room-full joining at once but not code guessing at speed.
  const limit = await checkRateLimit(sql, `room-join:${clientIp(req.headers['x-forwarded-for'])}`, 60, 60)
  if (!limit.ok) return tooMany(res, limit.retryAfter)

  const body = (req.body ?? {}) as Record<string, unknown>
  const code = normalizeRoomCode(body.code)
  const name = cleanText(body.name, MAX_DISPLAY_NAME)
  if (!name) {
    res.status(400).json({ error: `Enter your name (up to ${MAX_DISPLAY_NAME} characters).` })
    return
  }
  if (!code) {
    res.status(404).json({ error: 'No open room has that code. Check it and try again.' })
    return
  }

  const rooms = (await sql`
    SELECT id, code, name, expires_at, ended_at FROM rooms WHERE code = ${code}
  `) as { id: string; code: string; name: string; expires_at: string; ended_at: string | null }[]
  const room = rooms[0]
  if (!room || !isRoomLive(room)) {
    res.status(404).json({ error: 'No open room has that code. Check it and try again.' })
    return
  }
  const token = makeAttendeeToken()
  // The size limit is checked inside the insert, so a rush of joins can't
  // push past it.
  const inserted = (await sql`
    INSERT INTO room_members (room_id, display_name, token_hash)
    SELECT ${room.id}, ${name}, ${hashAttendeeToken(token)}
    WHERE (SELECT count(*) FROM room_members WHERE room_id = ${room.id}) < ${MAX_ROOM_MEMBERS}
    RETURNING id
  `) as { id: string }[]
  if (inserted.length === 0) {
    res.status(409).json({ error: 'This room is full.' })
    return
  }
  const member: MemberRow = {
    member_id: inserted[0].id,
    display_name: name,
    room_id: room.id,
    code: room.code,
    name: room.name,
    expires_at: room.expires_at,
    ended_at: room.ended_at,
  }
  res.status(201).json({ token, ...(await stateFor(member)) })
}

async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' })
    return
  }
  const body = (req.body ?? {}) as Record<string, unknown>

  try {
    if (req.method === 'POST' && body.action === 'join') return await join(req, res)

    const token = attendeeTokenFrom(req.headers.authorization)
    if (!token) {
      res.status(401).json({ error: 'invalid token' })
      return
    }
    const tokenHash = hashAttendeeToken(token)
    // By token, not IP: the whole room polls from one office address.
    const limit = await checkRateLimit(sql, `room:${tokenHash.slice(0, 32)}`, 40, 60)
    if (!limit.ok) return tooMany(res, limit.retryAfter)

    const rows = (await sql`
      UPDATE room_members m SET last_seen_at = now()
      FROM rooms r
      WHERE m.token_hash = ${tokenHash} AND r.id = m.room_id
      RETURNING m.id AS member_id, m.display_name, r.id AS room_id, r.code, r.name, r.expires_at, r.ended_at
    `) as MemberRow[]
    const member = rows[0]
    if (!member) {
      // Removed by the trainer, left on another device, or the room was
      // deleted a week after it closed.
      res.status(404).json({ error: 'gone' })
      return
    }

    if (req.method === 'GET') {
      await sweepClosedRooms(sql, false)
      res.status(200).json(await stateFor(member))
      return
    }

    switch (body.action) {
      case 'run':
        if (!isUuid(body.promptId)) {
          res.status(400).json({ error: 'promptId is required' })
          return
        }
        await sql`
          INSERT INTO room_prompt_runs (prompt_id, member_id)
          SELECT id, ${member.member_id} FROM room_prompts WHERE id = ${body.promptId} AND room_id = ${member.room_id}
          ON CONFLICT DO NOTHING
        `
        res.status(204).end()
        return
      case 'leave':
        await sql`DELETE FROM room_members WHERE id = ${member.member_id}`
        res.status(204).end()
        return
      default:
        res.status(400).json({ error: 'unknown action' })
    }
  } catch (error) {
    console.error('[room] request failed', error)
    res.status(500).json({ error: 'internal error' })
  }
}

export default handler
