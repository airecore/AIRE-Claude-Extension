import type { VercelRequest, VercelResponse } from '@vercel/node'
import { neon } from '@neondatabase/serverless'
import { resolveEmail } from '../lib/resolve-email.js'
import { withRateLimit } from '../lib/with-rate-limit.js'
import { checkRateLimit } from '../lib/rate-limit.js'
import {
  cleanPromptText,
  cleanText,
  isUuid,
  makeRoomCode,
  MAX_PROMPT_NAME,
  MAX_ROOM_NAME,
  MAX_ROOM_PROMPTS,
  ROOM_HOURS,
  sweepClosedRooms,
} from '../lib/rooms.js'

const sql = neon(process.env.DATABASE_URL ?? '')

// The trainer's side of a training room (any signed-in account).
//
//   GET  /api/rooms                          -> the caller's live room, or { room: null }
//   POST /api/rooms { action: 'create', name }
//   POST /api/rooms { action: 'send', name, promptText, type }
//   POST /api/rooms { action: 'unsend', promptId }
//   POST /api/rooms { action: 'remove-member', memberId }
//   POST /api/rooms { action: 'end' }
//
// A trainer has at most one live room: starting a new one ends the old.
// Attendees use api/room.ts.

interface RoomRow {
  id: string
  code: string
  name: string
  created_at: string
  expires_at: string
}

/** Someone counts as "here" if their panel checked in recently. */
const PRESENT_SECONDS = 30

async function liveRoom(email: string): Promise<RoomRow | null> {
  const rows = (await sql`
    SELECT id, code, name, created_at, expires_at FROM rooms
    WHERE lower(host_email) = lower(${email}) AND ended_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC LIMIT 1
  `) as RoomRow[]
  return rows[0] ?? null
}

async function roomState(room: RoomRow): Promise<Record<string, unknown>> {
  const [members, prompts] = await Promise.all([
    sql`
      SELECT id, display_name, joined_at,
             last_seen_at > now() - make_interval(secs => ${PRESENT_SECONDS}) AS present
      FROM room_members WHERE room_id = ${room.id} ORDER BY joined_at
    ` as unknown as Promise<{ id: string; display_name: string; joined_at: string; present: boolean }[]>,
    sql`
      SELECT p.id, p.name, p.prompt_text, p.type, p.sent_at,
             (SELECT count(*)::int FROM room_prompt_runs r WHERE r.prompt_id = p.id) AS used_by
      FROM room_prompts p WHERE p.room_id = ${room.id} ORDER BY p.sent_at
    ` as unknown as Promise<{ id: string; name: string; prompt_text: string; type: string; sent_at: string; used_by: number }[]>,
  ])
  return {
    room: { id: room.id, code: room.code, name: room.name, createdAt: room.created_at, expiresAt: room.expires_at },
    members: members.map((m) => ({ id: m.id, name: m.display_name, joinedAt: m.joined_at, present: m.present })),
    prompts: prompts.map((p) => ({
      id: p.id,
      name: p.name,
      promptText: p.prompt_text,
      type: p.type,
      sentAt: p.sent_at,
      usedBy: p.used_by,
    })),
  }
}

async function createRoom(email: string, name: string): Promise<RoomRow> {
  await sweepClosedRooms(sql)
  await sql`UPDATE rooms SET ended_at = now() WHERE lower(host_email) = lower(${email}) AND ended_at IS NULL`
  // A clash with a code already in use is rare (33 million codes); retry.
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = (await sql`
      INSERT INTO rooms (code, name, host_email, expires_at)
      VALUES (${makeRoomCode()}, ${name}, ${email.toLowerCase()}, now() + make_interval(hours => ${ROOM_HOURS}))
      ON CONFLICT (code) DO NOTHING
      RETURNING id, code, name, created_at, expires_at
    `) as RoomRow[]
    if (rows[0]) return rows[0]
  }
  throw new Error('could not pick a free room code')
}

async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' })
    return
  }
  const email = await resolveEmail(req.headers.authorization)
  if (!email) {
    res.status(401).json({ error: 'invalid token' })
    return
  }

  try {
    if (req.method === 'GET') {
      await sweepClosedRooms(sql, false)
      const room = await liveRoom(email)
      res.status(200).json(room ? await roomState(room) : { room: null })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>

    if (body.action === 'create') {
      const name = cleanText(body.name, MAX_ROOM_NAME)
      if (!name) {
        res.status(400).json({ error: `Give the room a name (up to ${MAX_ROOM_NAME} characters).` })
        return
      }
      const limit = await checkRateLimit(sql, `room-create:${email.toLowerCase()}`, 10, 3600)
      if (!limit.ok) {
        res.setHeader('Retry-After', String(limit.retryAfter))
        res.status(429).json({ error: 'Too many rooms started. Try again later.' })
        return
      }
      res.status(201).json(await roomState(await createRoom(email, name)))
      return
    }

    const room = await liveRoom(email)
    if (!room) {
      res.status(404).json({ error: 'You have no open training room.' })
      return
    }

    switch (body.action) {
      case 'send': {
        const name = cleanText(body.name, MAX_PROMPT_NAME)
        const promptText = cleanPromptText(body.promptText)
        const type = body.type === 'skill' ? 'skill' : 'prompt'
        if (!name || !promptText) {
          res.status(400).json({ error: 'A prompt needs a name and some text.' })
          return
        }
        // The limit is checked inside the insert, so two quick sends can't
        // both slip past it.
        const inserted = (await sql`
          INSERT INTO room_prompts (room_id, name, prompt_text, type)
          SELECT ${room.id}, ${name}, ${promptText}, ${type}
          WHERE (SELECT count(*) FROM room_prompts WHERE room_id = ${room.id}) < ${MAX_ROOM_PROMPTS}
          RETURNING id
        `) as { id: string }[]
        if (inserted.length === 0) {
          res.status(400).json({ error: `A room holds up to ${MAX_ROOM_PROMPTS} prompts.` })
          return
        }
        break
      }
      case 'unsend':
        if (!isUuid(body.promptId)) {
          res.status(400).json({ error: 'promptId is required' })
          return
        }
        await sql`DELETE FROM room_prompts WHERE id = ${body.promptId} AND room_id = ${room.id}`
        break
      case 'remove-member':
        if (!isUuid(body.memberId)) {
          res.status(400).json({ error: 'memberId is required' })
          return
        }
        await sql`DELETE FROM room_members WHERE id = ${body.memberId} AND room_id = ${room.id}`
        break
      case 'end':
        await sql`UPDATE rooms SET ended_at = now() WHERE id = ${room.id}`
        res.status(200).json({ room: null })
        return
      default:
        res.status(400).json({ error: 'unknown action' })
        return
    }
    res.status(200).json(await roomState(room))
  } catch (error) {
    console.error('[rooms] request failed', error)
    res.status(500).json({ error: 'internal error' })
  }
}

// The trainer's screens refresh every few seconds; 120 a minute per IP
// leaves room for that plus a burst of sends.
export default withRateLimit(sql, 'rooms', 120, 60)(handler)
