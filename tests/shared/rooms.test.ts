import { describe, expect, it } from 'vitest'
import { joinLink, parseHostedRoom, parseJoinedRoom } from '../../src/shared/rooms'
import { nameFromEmail } from '../../src/sidepanel/room-controller'

describe('parseJoinedRoom', () => {
  it('reads the room, the attendee and their prompts', () => {
    const parsed = parseJoinedRoom({
      room: { code: 'AIRE-7K2QX', name: 'Claude 101', live: true, expiresAt: '2026-12-02T09:00:00Z' },
      you: { id: 'm1', name: 'Sam' },
      prompts: [
        { id: 'p1', name: 'A', promptText: 'a', type: 'skill', sentAt: '2026-12-01T09:00:00Z', used: true },
        { id: 'p2', name: 'B', promptText: 'b', type: 'weird', sentAt: '2026-12-01T09:01:00Z' },
        { name: 'no id' },
      ],
    })
    expect(parsed?.room).toEqual({ code: 'AIRE-7K2QX', name: 'Claude 101', live: true, expiresAt: '2026-12-02T09:00:00Z' })
    expect(parsed?.prompts.map((p) => [p.id, p.type, p.used])).toEqual([
      ['p1', 'skill', true],
      ['p2', 'prompt', false],
    ])
  })

  it('rejects a body without a room or attendee', () => {
    expect(parseJoinedRoom({ room: { code: 'x', name: 'y' } })).toBeNull()
    expect(parseJoinedRoom(null)).toBeNull()
  })
})

describe('parseHostedRoom', () => {
  it('reads members and use counts', () => {
    const parsed = parseHostedRoom({
      room: { id: 'r', code: 'AIRE-7K2QX', name: 'Claude 101', expiresAt: '2026-12-02T09:00:00Z' },
      members: [{ id: 'm1', name: 'Sam', joinedAt: 't', present: true }, { id: 7 }],
      prompts: [{ id: 'p1', name: 'A', promptText: 'a', type: 'prompt', sentAt: 't', usedBy: 3 }],
    })
    expect(parsed?.members).toEqual([{ id: 'm1', name: 'Sam', joinedAt: 't', present: true }])
    expect(parsed?.prompts[0].usedBy).toBe(3)
  })
})

describe('joinLink', () => {
  it('points at the join page with the code', () => {
    expect(joinLink('AIRE-7K2QX')).toMatch(/\/join\.html\?code=AIRE-7K2QX$/)
  })
})

describe('nameFromEmail', () => {
  it('turns an address into a starting name', () => {
    expect(nameFromEmail('luke.herod@getaiready.now')).toBe('Luke Herod')
    expect(nameFromEmail('jamie_o-neill@acme.test')).toBe('Jamie O Neill')
    expect(nameFromEmail('sam99@x.com')).toBe('Sam')
  })
})
