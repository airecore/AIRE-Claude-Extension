import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createHash } from 'node:crypto'

// The attendee API with a fake database: each query is matched by its
// text, and every query (with its values) is recorded for the assertions.

interface Call {
  text: string
  values: unknown[]
}

const db = vi.hoisted(() => ({
  calls: [] as Call[],
  answer: (_text: string, _values: unknown[]): unknown[] => [],
}))

vi.mock('@neondatabase/serverless', () => ({
  neon: () => (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim()
    db.calls.push({ text, values })
    return Promise.resolve(db.answer(text, values))
  },
}))

vi.mock('../lib/rate-limit.js', () => ({
  checkRateLimit: async () => ({ ok: true, retryAfter: 0 }),
  clientIp: () => 'test-ip',
}))

const LIVE_ROOM = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'AIRE-7K2QX',
  name: 'Claude 101',
  expires_at: new Date(Date.now() + 3600_000).toISOString(),
  ended_at: null,
}

async function loadHandler() {
  vi.resetModules()
  return (await import('./room.js')).default
}

function makeRes(): VercelResponse & { statusCode: number; body: unknown } {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(payload: unknown) {
      this.body = payload
      return this
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value
      return this
    },
    end() {
      return this
    },
  }
  return res as unknown as VercelResponse & { statusCode: number; body: unknown }
}

function req(method: string, body: unknown, authorization?: string): VercelRequest {
  return { method, body, headers: authorization ? { authorization } : {} } as unknown as VercelRequest
}

describe('joining a room', () => {
  beforeEach(() => {
    db.calls = []
    db.answer = (text) => {
      if (text.startsWith('SELECT id, code, name, expires_at, ended_at FROM rooms')) return [LIVE_ROOM]
      if (text.startsWith('SELECT count(*)::int AS n FROM room_members')) return [{ n: 3 }]
      if (text.startsWith('INSERT INTO room_members')) return [{ id: '22222222-2222-4222-8222-222222222222' }]
      return []
    }
  })

  it('needs a name', async () => {
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'join', code: 'AIRE-7K2QX', name: '  ' }), res)
    expect(res.statusCode).toBe(400)
    expect(db.calls).toHaveLength(0)
  })

  it('turns away a code that cannot exist without asking the database', async () => {
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'join', code: 'hello', name: 'Sam' }), res)
    expect(res.statusCode).toBe(404)
    expect(db.calls).toHaveLength(0)
  })

  it('turns away a room the trainer has ended', async () => {
    db.answer = (text) =>
      text.startsWith('SELECT id, code, name') ? [{ ...LIVE_ROOM, ended_at: new Date().toISOString() }] : []
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'join', code: 'aire 7k2qx', name: 'Sam' }), res)
    expect(res.statusCode).toBe(404)
  })

  it('joins with a name only, storing a hash of the token and nothing else about the person', async () => {
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'join', code: '7k2qx', name: '  Sam  Lee ' }, 'Bearer some-clerk-token'), res)
    expect(res.statusCode).toBe(201)
    const body = res.body as { token: string; room: { name: string; live: boolean }; you: { name: string } }
    expect(body.token).toMatch(/^room_[0-9a-f]{64}$/)
    expect(body.room).toMatchObject({ name: 'Claude 101', live: true })
    expect(body.you.name).toBe('Sam Lee')

    const insert = db.calls.find((c) => c.text.startsWith('INSERT INTO room_members'))!
    const hash = createHash('sha256').update(body.token).digest('hex')
    expect(insert.values).toEqual([LIVE_ROOM.id, 'Sam Lee', hash, LIVE_ROOM.id, 200])
    expect(JSON.stringify(db.calls)).not.toContain(body.token)
    expect(JSON.stringify(db.calls)).not.toContain('clerk')
  })

  it('stops joining once the room is full', async () => {
    const answer = db.answer
    db.answer = (text, values) => (text.startsWith('INSERT INTO room_members') ? [] : answer(text, values))
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'join', code: 'AIRE-7K2QX', name: 'Sam' }), res)
    expect(res.statusCode).toBe(409)
  })
})

describe('using a room', () => {
  const token = `room_${'a'.repeat(64)}`

  beforeEach(() => {
    db.calls = []
    db.answer = (text) =>
      text.startsWith('UPDATE room_members m SET last_seen_at')
        ? [{ member_id: '22222222-2222-4222-8222-222222222222', display_name: 'Sam', room_id: LIVE_ROOM.id, code: LIVE_ROOM.code, name: LIVE_ROOM.name, expires_at: LIVE_ROOM.expires_at, ended_at: null }]
        : text.includes('FROM room_prompts p')
          ? [{ id: 'p1', name: 'Summarise', prompt_text: 'Summarise this.', type: 'prompt', sent_at: '2026-12-01T10:00:00Z', used: false }]
          : []
  })

  it('needs an attendee token, not a sign-in token', async () => {
    const res = makeRes()
    await (await loadHandler())(req('GET', undefined, 'Bearer eyJhbGciOiJIUzI1NiJ9.x.y'), res)
    expect(res.statusCode).toBe(401)
  })

  it('returns the room and its prompts', async () => {
    const res = makeRes()
    await (await loadHandler())(req('GET', undefined, `Bearer ${token}`), res)
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({
      room: { name: 'Claude 101', live: true },
      you: { name: 'Sam' },
      prompts: [{ id: 'p1', name: 'Summarise', promptText: 'Summarise this.', used: false }],
    })
  })

  it('says gone when the trainer removed them', async () => {
    db.answer = () => []
    const res = makeRes()
    await (await loadHandler())(req('GET', undefined, `Bearer ${token}`), res)
    expect(res.statusCode).toBe(404)
    expect(res.body).toEqual({ error: 'gone' })
  })

  it('counts a run only for a real prompt id', async () => {
    const handler = await loadHandler()
    const bad = makeRes()
    await handler(req('POST', { action: 'run', promptId: "x' OR 1=1" }, `Bearer ${token}`), bad)
    expect(bad.statusCode).toBe(400)

    const ok = makeRes()
    await handler(req('POST', { action: 'run', promptId: '33333333-3333-4333-8333-333333333333' }, `Bearer ${token}`), ok)
    expect(ok.statusCode).toBe(204)
    expect(db.calls.some((c) => c.text.startsWith('INSERT INTO room_prompt_runs'))).toBe(true)
  })

  it('leaving deletes the attendee', async () => {
    const res = makeRes()
    await (await loadHandler())(req('POST', { action: 'leave' }, `Bearer ${token}`), res)
    expect(res.statusCode).toBe(204)
    expect(db.calls.some((c) => c.text.startsWith('DELETE FROM room_members WHERE id'))).toBe(true)
  })
})
