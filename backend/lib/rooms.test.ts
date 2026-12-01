import { describe, expect, it } from 'vitest'
import {
  attendeeTokenFrom,
  cleanPromptText,
  cleanText,
  CODE_ALPHABET,
  hashAttendeeToken,
  isRoomLive,
  isUuid,
  makeAttendeeToken,
  makeRoomCode,
  normalizeRoomCode,
} from './rooms'

describe('room codes', () => {
  it('makes AIRE- plus five unambiguous characters', () => {
    const code = makeRoomCode()
    expect(code).toMatch(/^AIRE-[A-Z2-9]{5}$/)
    expect(code.slice(5)).not.toMatch(/[01IO]/)
    for (const ch of code.slice(5)) expect(CODE_ALPHABET).toContain(ch)
  })

  it('accepts what people actually type', () => {
    expect(normalizeRoomCode('AIRE-7K2QX')).toBe('AIRE-7K2QX')
    expect(normalizeRoomCode(' aire 7k2qx ')).toBe('AIRE-7K2QX')
    expect(normalizeRoomCode('7k2qx')).toBe('AIRE-7K2QX')
    expect(normalizeRoomCode('aire-7k-2qx')).toBe('AIRE-7K2QX')
  })

  it('rejects anything that cannot be a code', () => {
    expect(normalizeRoomCode('')).toBeNull()
    expect(normalizeRoomCode('AIRE-7K2Q')).toBeNull()
    expect(normalizeRoomCode('AIRE-7K2QXY')).toBeNull()
    expect(normalizeRoomCode('AIRE-0O1IX')).toBeNull()
    expect(normalizeRoomCode(42)).toBeNull()
  })
})

describe('cleanText', () => {
  it('trims, single-spaces and drops control characters', () => {
    expect(cleanText('  Sam\n  Lee\u0007 ', 40)).toBe('Sam Lee')
  })
  it('rejects empty, too long and non-text', () => {
    expect(cleanText('   ', 40)).toBeNull()
    expect(cleanText('x'.repeat(41), 40)).toBeNull()
    expect(cleanText(null, 40)).toBeNull()
  })
})

describe('cleanPromptText', () => {
  it('keeps line breaks', () => {
    expect(cleanPromptText(' line one\r\nline two ')).toBe('line one\nline two')
  })
  it('rejects empty', () => {
    expect(cleanPromptText('  \n ')).toBeNull()
  })
})

describe('attendee tokens', () => {
  it('are read only from a well-formed room bearer header', () => {
    const token = makeAttendeeToken()
    expect(attendeeTokenFrom(`Bearer ${token}`)).toBe(token)
    expect(attendeeTokenFrom('Bearer eyJhbGciOi.x.y')).toBeNull()
    expect(attendeeTokenFrom('Bearer room_short')).toBeNull()
    expect(attendeeTokenFrom(undefined)).toBeNull()
  })
  it('hash the same way every time, and differently per token', () => {
    const a = makeAttendeeToken()
    expect(hashAttendeeToken(a)).toBe(hashAttendeeToken(a))
    expect(hashAttendeeToken(a)).not.toBe(hashAttendeeToken(makeAttendeeToken()))
  })
})

describe('isRoomLive', () => {
  const now = Date.parse('2026-12-01T12:00:00Z')
  it('is live until ended or expired', () => {
    expect(isRoomLive({ ended_at: null, expires_at: '2026-12-02T00:00:00Z' }, now)).toBe(true)
    expect(isRoomLive({ ended_at: '2026-12-01T11:00:00Z', expires_at: '2026-12-02T00:00:00Z' }, now)).toBe(false)
    expect(isRoomLive({ ended_at: null, expires_at: '2026-12-01T11:59:00Z' }, now)).toBe(false)
  })
})

describe('isUuid', () => {
  it('accepts uuids only', () => {
    expect(isUuid('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true)
    expect(isUuid("1' OR '1'='1")).toBe(false)
    expect(isUuid(7)).toBe(false)
  })
})
