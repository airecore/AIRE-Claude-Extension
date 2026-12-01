import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'

// The trainer API with a fake database (see room.test.ts).

interface Call {
  text: string
  values: unknown[]
}

const db = vi.hoisted(() => ({
  calls: [] as Call[],
  answer: (_text: string, _values: unknown[]): unknown[] => [],
  email: 'trainer@aire.test' as string | null,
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
vi.mock('../lib/resolve-email.js', () => ({ resolveEmail: async () => db.email }))

const ROOM = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'AIRE-7K2QX',
  name: 'Claude 101',
  created_at: '2026-12-01T09:00:00Z',
  expires_at: '2026-12-02T09:00:00Z',
}

async function loadHandler() {
  vi.resetModules()
  return (await import('./rooms.js')).default
}

function makeRes(): VercelResponse & { statusCode: number; body: unknown } {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(payload: unknown) {
      this.body = payload
      return this
    },
    setHeader() {
      return this
    },
    end() {
      return this
    },
  }
  return res as unknown as VercelResponse & { statusCode: number; body: unknown }
}

const post = (body: unknown) =>
  ({ method: 'POST', body, headers: { authorization: 'Bearer t' } }) as unknown as VercelRequest

describe('trainer room API', () => {
  beforeEach(() => {
    db.calls = []
    db.email = 'trainer@aire.test'
    db.answer = (text) => {
      if (text.startsWith('SELECT id, code, name, created_at, expires_at FROM rooms')) return [ROOM]
      if (text.startsWith('INSERT INTO rooms')) return [ROOM]
      if (text.startsWith('INSERT INTO room_prompts')) return [{ id: 'new' }]
      return []
    }
  })

  it('needs a signed-in trainer', async () => {
    db.email = null
    const res = makeRes()
    await (await loadHandler())(post({ action: 'create', name: 'Claude 101' }), res)
    expect(res.statusCode).toBe(401)
  })

  it('starting a room ends the trainer’s previous one and returns the new code', async () => {
    const res = makeRes()
    await (await loadHandler())(post({ action: 'create', name: '  Claude 101 ' }), res)
    expect(res.statusCode).toBe(201)
    expect(res.body).toMatchObject({ room: { code: 'AIRE-7K2QX', name: 'Claude 101' }, members: [], prompts: [] })
    const texts = db.calls.map((c) => c.text)
    expect(texts.findIndex((t) => t.startsWith('UPDATE rooms SET ended_at'))).toBeLessThan(
      texts.findIndex((t) => t.startsWith('INSERT INTO rooms')),
    )
    const insert = db.calls.find((c) => c.text.startsWith('INSERT INTO rooms'))!
    expect(insert.values[0]).toMatch(/^AIRE-[A-Z2-9]{5}$/)
    expect(insert.values.slice(1, 3)).toEqual(['Claude 101', 'trainer@aire.test'])
  })

  it('a room needs a name', async () => {
    const res = makeRes()
    await (await loadHandler())(post({ action: 'create', name: '' }), res)
    expect(res.statusCode).toBe(400)
  })

  it('sends a prompt into the trainer’s own live room only', async () => {
    const res = makeRes()
    await (await loadHandler())(post({ action: 'send', name: 'Summarise', promptText: 'Summarise\nthis.', type: 'prompt' }), res)
    expect(res.statusCode).toBe(200)
    const insert = db.calls.find((c) => c.text.startsWith('INSERT INTO room_prompts'))!
    expect(insert.values).toEqual([ROOM.id, 'Summarise', 'Summarise\nthis.', 'prompt', ROOM.id, 100])
  })

  it('refuses a prompt past the room limit', async () => {
    const answer = db.answer
    db.answer = (text, values) => (text.startsWith('INSERT INTO room_prompts') ? [] : answer(text, values))
    const res = makeRes()
    await (await loadHandler())(post({ action: 'send', name: 'x', promptText: 'y' }), res)
    expect(res.statusCode).toBe(400)
  })

  it('closed rooms are deleted a week after they close, counted from when they were ended', async () => {
    const res = makeRes()
    await (await loadHandler())(post({ action: 'create', name: 'Next class' }), res)
    const sweep = db.calls.find((c) => c.text.startsWith('DELETE FROM rooms'))!
    expect(sweep.text).toContain('coalesce(ended_at, expires_at)')
    expect(sweep.values).toEqual([7])
  })

  it('cannot send without a live room', async () => {
    db.answer = () => []
    const res = makeRes()
    await (await loadHandler())(post({ action: 'send', name: 'x', promptText: 'y' }), res)
    expect(res.statusCode).toBe(404)
  })

  it('removing a prompt or person is scoped to the trainer’s room and checks the id', async () => {
    const handler = await loadHandler()
    const bad = makeRes()
    await handler(post({ action: 'remove-member', memberId: 'nope' }), bad)
    expect(bad.statusCode).toBe(400)
    const ok = makeRes()
    await handler(post({ action: 'unsend', promptId: '33333333-3333-4333-8333-333333333333' }), ok)
    expect(ok.statusCode).toBe(200)
    const del = db.calls.find((c) => c.text.startsWith('DELETE FROM room_prompts'))!
    expect(del.values).toEqual(['33333333-3333-4333-8333-333333333333', ROOM.id])
  })

  it('ending a room', async () => {
    const res = makeRes()
    await (await loadHandler())(post({ action: 'end' }), res)
    expect(res.body).toEqual({ room: null })
    expect(db.calls.some((c) => c.text.startsWith('UPDATE rooms SET ended_at = now() WHERE id'))).toBe(true)
  })
})
