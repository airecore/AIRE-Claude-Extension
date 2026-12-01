import { createHash, randomBytes, randomInt } from 'node:crypto'

// Pure helpers for training rooms (api/rooms.ts for trainers, api/room.ts
// for attendees). Kept free of the database so they are unit-tested alone.

/** No 0/O or 1/I: the code is read off a projector across a room. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_PREFIX = 'AIRE-'
const CODE_LENGTH = 5

/** How long a room stays open, and how long its data is kept after. */
export const ROOM_HOURS = 24
export const ROOM_KEEP_DAYS = 7

export const MAX_ROOM_NAME = 60
export const MAX_DISPLAY_NAME = 40
export const MAX_PROMPT_NAME = 80
export const MAX_PROMPT_TEXT = 20000
export const MAX_ROOM_PROMPTS = 100
export const MAX_ROOM_MEMBERS = 200

/** "AIRE-7K2QX": 32^5 (about 33 million) possible codes. */
export function makeRoomCode(pick: (max: number) => number = randomInt): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[pick(CODE_ALPHABET.length)]
  return CODE_PREFIX + code
}

/**
 * What someone typed ("aire 7k2qx", "7K2QX", "AIRE-7K2QX ") as the stored
 * code, or null if it cannot be one.
 */
export function normalizeRoomCode(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let body = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (body.startsWith('AIRE')) body = body.slice(4)
  if (body.length !== CODE_LENGTH) return null
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return null
  return CODE_PREFIX + body
}

/** Trimmed, single-spaced, no control characters; null if empty or too long. */
export function cleanText(input: unknown, max: number): string | null {
  if (typeof input !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const text = input.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (text.length === 0 || text.length > max) return null
  return text
}

/** Prompt bodies keep their line breaks; only trimmed and length-checked. */
export function cleanPromptText(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const text = input.replace(/\r\n/g, '\n').trim()
  if (text.length === 0 || text.length > MAX_PROMPT_TEXT) return null
  return text
}

/** Attendee tokens look like "room_<64 hex>"; only their hash is stored. */
export const ROOM_TOKEN_PREFIX = 'room_'

export function makeAttendeeToken(): string {
  return ROOM_TOKEN_PREFIX + randomBytes(32).toString('hex')
}

export function hashAttendeeToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** The attendee token in an Authorization header, or null. */
export function attendeeTokenFrom(header: string | undefined): string | null {
  if (typeof header !== 'string' || !header.startsWith(`Bearer ${ROOM_TOKEN_PREFIX}`)) return null
  const token = header.slice('Bearer '.length).trim()
  return /^room_[0-9a-f]{64}$/.test(token) ? token : null
}

/** A room is live until it is ended or its 24 hours run out. */
export function isRoomLive(room: { ended_at: string | Date | null; expires_at: string | Date }, now = Date.now()): boolean {
  return room.ended_at === null && new Date(room.expires_at).getTime() > now
}

/** Ids from clients are checked before they reach a uuid column, so a bad
 * one is a 400, not a database error. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>

/**
 * Deletes rooms (with their members, prompts and runs) a week after they
 * closed, ended early or not. Called on every room start and on about 1 in
 * 50 room requests, so it runs even when nobody starts a new room.
 */
export async function sweepClosedRooms(sql: Sql, always = true): Promise<void> {
  if (!always && Math.random() >= 0.02) return
  await sql`DELETE FROM rooms WHERE coalesce(ended_at, expires_at) < now() - make_interval(days => ${ROOM_KEEP_DAYS})`
}
