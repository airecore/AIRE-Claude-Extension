import { API_BASE_URL } from './api-base'

// Training rooms: a trainer starts a room, attendees join with its code and
// a name, and every prompt the trainer sends shows up in their sidebar.
// Trainer calls use the sign-in token (backend api/rooms.ts); attendee
// calls use the attendee token joining returns (api/room.ts), kept here in
// chrome.storage.local so the room survives closing the panel.

export interface RoomPrompt {
  id: string
  name: string
  promptText: string
  type: 'prompt' | 'skill'
  sentAt: string
}

export interface HostedRoom {
  room: { id: string; code: string; name: string; expiresAt: string }
  members: { id: string; name: string; joinedAt: string; present: boolean }[]
  prompts: (RoomPrompt & { usedBy: number })[]
}

export interface JoinedRoom {
  room: { code: string; name: string; live: boolean; expiresAt: string }
  you: { id: string; name: string }
  prompts: (RoomPrompt & { used: boolean })[]
}

export type RoomResult<T> = { ok: true; value: T } | { ok: false; error: string; gone?: boolean }

const OFFLINE = 'Could not reach the training room. Check your connection and try again.'
const ATTENDEE_KEY = 'aire.roomAttendee'

/** The address people can type in, or scan, to see how to join. */
export function joinLink(code: string): string {
  return `${API_BASE_URL}/join.html?code=${encodeURIComponent(code)}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

function parsePrompt(raw: unknown): RoomPrompt | null {
  if (!isRecord(raw)) return null
  const id = str(raw.id)
  const name = str(raw.name)
  const promptText = str(raw.promptText)
  const sentAt = str(raw.sentAt)
  if (!id || !name || promptText === null || !sentAt) return null
  return { id, name, promptText, sentAt, type: raw.type === 'skill' ? 'skill' : 'prompt' }
}

export function parseHostedRoom(raw: unknown): HostedRoom | null {
  if (!isRecord(raw) || !isRecord(raw.room)) return null
  const { id, code, name, expiresAt } = raw.room
  if (typeof id !== 'string' || typeof code !== 'string' || typeof name !== 'string' || typeof expiresAt !== 'string') {
    return null
  }
  const members = (Array.isArray(raw.members) ? raw.members : []).flatMap((m) =>
    isRecord(m) && typeof m.id === 'string' && typeof m.name === 'string'
      ? [{ id: m.id, name: m.name, joinedAt: str(m.joinedAt) ?? '', present: m.present === true }]
      : [],
  )
  const prompts = (Array.isArray(raw.prompts) ? raw.prompts : []).flatMap((p) => {
    const prompt = parsePrompt(p)
    return prompt && isRecord(p) ? [{ ...prompt, usedBy: typeof p.usedBy === 'number' ? p.usedBy : 0 }] : []
  })
  return { room: { id, code, name, expiresAt }, members, prompts }
}

export function parseJoinedRoom(raw: unknown): JoinedRoom | null {
  if (!isRecord(raw) || !isRecord(raw.room) || !isRecord(raw.you)) return null
  const { code, name, expiresAt } = raw.room
  const youId = str(raw.you.id)
  const youName = str(raw.you.name)
  if (typeof code !== 'string' || typeof name !== 'string' || !youId || !youName) return null
  const prompts = (Array.isArray(raw.prompts) ? raw.prompts : []).flatMap((p) => {
    const prompt = parsePrompt(p)
    return prompt && isRecord(p) ? [{ ...prompt, used: p.used === true }] : []
  })
  return {
    room: { code, name, live: raw.room.live === true, expiresAt: typeof expiresAt === 'string' ? expiresAt : '' },
    you: { id: youId, name: youName },
    prompts,
  }
}

async function call(path: string, token: string | null, init: RequestInit = {}): Promise<{ status: number; body: unknown } | null> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    const body = response.status === 204 ? null : await response.json().catch(() => null)
    return { status: response.status, body }
  } catch (error) {
    console.debug('[Claude Tools] training room request failed', error)
    return null
  }
}

function errorOf(result: { status: number; body: unknown } | null): string {
  if (!result) return OFFLINE
  if (result.status === 429) return 'Too many requests. Wait a moment and try again.'
  if (isRecord(result.body) && typeof result.body.error === 'string' && result.status < 500) return result.body.error
  return 'Something went wrong with the training room. Try again.'
}

// --- Trainer ---------------------------------------------------------------

/** The trainer's live room; value null when they have none. */
export async function fetchHostedRoom(idToken: string): Promise<RoomResult<HostedRoom | null>> {
  const result = await call('/api/rooms', idToken)
  if (result?.status === 200) {
    if (isRecord(result.body) && result.body.room === null) return { ok: true, value: null }
    const room = parseHostedRoom(result.body)
    if (room) return { ok: true, value: room }
  }
  return { ok: false, error: errorOf(result) }
}

type HostAction =
  | { action: 'create'; name: string }
  | { action: 'send'; name: string; promptText: string; type: 'prompt' | 'skill' }
  | { action: 'unsend'; promptId: string }
  | { action: 'remove-member'; memberId: string }
  | { action: 'end' }

export async function hostRoomAction(idToken: string, body: HostAction): Promise<RoomResult<HostedRoom | null>> {
  const result = await call('/api/rooms', idToken, { method: 'POST', body: JSON.stringify(body) })
  if (result && (result.status === 200 || result.status === 201)) {
    if (isRecord(result.body) && result.body.room === null) return { ok: true, value: null }
    const room = parseHostedRoom(result.body)
    if (room) return { ok: true, value: room }
  }
  return { ok: false, error: errorOf(result) }
}

// --- Attendee --------------------------------------------------------------

export interface AttendeeSession {
  token: string
  code: string
  roomName: string
}

export async function getAttendeeSession(): Promise<AttendeeSession | null> {
  const raw = (await chrome.storage.local.get(ATTENDEE_KEY))[ATTENDEE_KEY]
  if (!isRecord(raw) || typeof raw.token !== 'string' || typeof raw.code !== 'string') return null
  return {
    token: raw.token,
    code: raw.code,
    roomName: typeof raw.roomName === 'string' ? raw.roomName : raw.code,
  }
}

export async function setAttendeeSession(session: AttendeeSession | null): Promise<void> {
  if (session) await chrome.storage.local.set({ [ATTENDEE_KEY]: session })
  else await chrome.storage.local.remove(ATTENDEE_KEY)
}

export async function joinRoom(code: string, name: string): Promise<RoomResult<{ token: string; room: JoinedRoom }>> {
  const result = await call('/api/room', null, { method: 'POST', body: JSON.stringify({ action: 'join', code, name }) })
  if (result?.status === 201 && isRecord(result.body) && typeof result.body.token === 'string') {
    const room = parseJoinedRoom(result.body)
    if (room) return { ok: true, value: { token: result.body.token, room } }
  }
  return { ok: false, error: errorOf(result) }
}

export async function fetchJoinedRoom(token: string): Promise<RoomResult<JoinedRoom>> {
  const result = await call('/api/room', token)
  if (result?.status === 200) {
    const room = parseJoinedRoom(result.body)
    if (room) return { ok: true, value: room }
  }
  // 404: the trainer removed them, or the room was deleted after closing.
  return { ok: false, error: errorOf(result), gone: result?.status === 404 || result?.status === 401 }
}

export async function reportRoomRun(token: string, promptId: string): Promise<void> {
  await call('/api/room', token, { method: 'POST', body: JSON.stringify({ action: 'run', promptId }) })
}

/** True once the server has deleted the attendee (or they were already gone). */
export async function leaveRoom(token: string): Promise<boolean> {
  const result = await call('/api/room', token, { method: 'POST', body: JSON.stringify({ action: 'leave' }) })
  return result !== null && (result.status === 204 || result.status === 404 || result.status === 401)
}
