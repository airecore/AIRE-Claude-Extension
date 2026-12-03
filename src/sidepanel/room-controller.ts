import {
  fetchHostedRoom,
  fetchJoinedRoom,
  getAttendeeSession,
  hostRoomAction,
  joinLink,
  joinRoom,
  leaveRoom,
  reportRoomRun,
  setAttendeeSession,
  type AttendeeSession,
  type HostedRoom,
  type JoinedRoom,
} from '../shared/rooms'
import { AIRE_LIBRARY } from '../shared/library'
import type { Button } from '../shared/types'
import type { ToolService } from '../shared/tool-service'
import type { QaEventName } from '../shared/qa/events'
import { clearSendDraft, type HostRoomContext, type JoinRoomContext, type RoomSectionContext } from './RoomViews'

// State and actions for training rooms, kept out of main.ts. main.ts hands
// over what a room needs from the rest of the panel (sign-in token, the
// chat-box insert, redraw), shows rooms.view() in renderApp, and calls
// tick() on a timer so new prompts and new attendees show up live.

export const ROOM_RUN_KEY = '__room_prompt_run__'
const POLL_MS = 5000

export interface RoomDeps {
  getToken: () => Promise<string | null>
  getSession: () => { email: string } | null
  toolService: ToolService
  /** Types a prompt into the chat tab; onSent fires once it is sent. */
  insert: (key: string, prompt: { name: string; promptText: string; type: 'prompt' | 'skill' }, onSent: () => void) => Promise<void>
  runError: () => string | null
  announce: (message: string) => void
  track: (name: QaEventName) => void
  redraw: () => Promise<void>
  /** Which screen is showing; rooms add 'room-join' and 'room-host'. */
  getMode: () => string
  setMode: (mode: 'list' | 'room-join' | 'room-host' | 'settings') => void
  showTab: (tabId: string) => void
  allButtons: () => Button[]
}

export interface RoomView {
  section: (RoomSectionContext & { joined: JoinedRoom }) | null
  join: JoinRoomContext
  host: HostRoomContext
  /** Header button: join a room, or open the room you are running. */
  header: { label: string; onClick: () => void } | null
}

/** "luke.herod@x.com" -> "Luke Herod": a starting point for the name field. */
export function nameFromEmail(email: string): string {
  return email
    .split('@')[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).replace(/\d+$/, ''))
    .join(' ')
    .trim()
}

export function createRoomController(deps: RoomDeps) {
  let attendee: AttendeeSession | null = null
  let joined: JoinedRoom | null = null
  /** Prompt ids already on screen; anything else arriving is announced. */
  let known = new Set<string>()
  const justArrived = new Set<string>()
  const joinForm = { code: '', name: '', busy: false, error: null as string | null }

  let hosted: HostedRoom | null = null
  let hostChecked = false
  const host = { loading: false, busy: false, error: null as string | null, copied: false }
  let timer: ReturnType<typeof setInterval> | null = null
  let ticking = false

  function setJoined(next: JoinedRoom | null, announceNew: boolean): boolean {
    const changed = JSON.stringify(next) !== JSON.stringify(joined)
    if (next && announceNew) {
      const fresh = next.prompts.filter((p) => !known.has(p.id))
      for (const p of fresh) justArrived.add(p.id)
      if (fresh.length === 1) deps.announce(`Your trainer sent a prompt: ${fresh[0].name}.`)
      else if (fresh.length > 1) deps.announce(`Your trainer sent ${fresh.length} prompts.`)
      if (joined?.room.live && !next.room.live) deps.announce('Your trainer has ended the training room.')
    }
    joined = next
    known = new Set(next?.prompts.map((p) => p.id) ?? [])
    return changed
  }

  async function dropAttendee(message: string | null): Promise<void> {
    attendee = null
    setJoined(null, false)
    await setAttendeeSession(null)
    if (message) deps.announce(message)
  }

  async function pollJoined(announceNew: boolean): Promise<boolean> {
    if (!attendee) return false
    const token = attendee.token
    const result = await fetchJoinedRoom(token)
    // Left (or joined another room) while this was in flight: ignore it.
    if (attendee?.token !== token) return false
    if (!result.ok) {
      if (result.gone) {
        await dropAttendee('You are no longer in the training room.')
        return true
      }
      return false // offline: keep showing what we have
    }
    return setJoined(result.value, announceNew)
  }

  async function pollHosted(): Promise<boolean> {
    const token = deps.getSession() ? await deps.getToken() : null
    if (!token) {
      const changed = hosted !== null
      hosted = null
      hostChecked = true
      return changed
    }
    const result = await fetchHostedRoom(token)
    hostChecked = true
    if (!result.ok) return false
    const changed = JSON.stringify(result.value) !== JSON.stringify(hosted)
    hosted = result.value
    return changed
  }

  let redrawPending = false

  /** Focus is in the send form, or its picker is open. */
  function trainerIsTyping(): boolean {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.closest('.room-send')) return true
    return Boolean(document.querySelector('.room-send .dropdown-panel:not([hidden])'))
  }

  async function tick(): Promise<void> {
    if (ticking || document.visibilityState === 'hidden') return
    ticking = true
    try {
      const mode = deps.getMode()
      let changed = await pollJoined(true)
      if (mode === 'room-host') changed = (await pollHosted()) || changed
      // Redraw only on a change, so an open menu or a half-typed form is
      // left alone while nothing is happening. On the trainer's screen a
      // change waits while they are typing a prompt or choosing one.
      if (changed) redrawPending = true
      const busyTyping = mode === 'room-host' && trainerIsTyping()
      if (redrawPending && !busyTyping && (mode === 'list' || mode === 'room-host')) {
        redrawPending = false
        await deps.redraw()
      }
    } finally {
      ticking = false
    }
  }

  async function hostAction(body: Parameters<typeof hostRoomAction>[1], done?: () => void): Promise<boolean> {
    const token = await deps.getToken()
    if (!token) {
      host.error = 'Sign in again to manage your room.'
      await deps.redraw()
      return false
    }
    host.busy = true
    host.error = null
    await deps.redraw()
    const result = await hostRoomAction(token, body)
    host.busy = false
    if (result.ok) {
      hosted = result.value
      done?.()
    } else {
      host.error = result.error
      deps.announce(result.error)
    }
    await deps.redraw()
    return result.ok
  }

  function picks(): HostRoomContext['picks'] {
    const own = deps.allButtons().map((b) => ({ group: 'Your prompts', name: b.name, promptText: b.prompt, type: b.type }))
    const library = AIRE_LIBRARY.sections.flatMap((section) =>
      section.items.map((item) => ({ group: section.title, name: item.name, promptText: item.prompt, type: item.type })),
    )
    return [...own, ...library]
  }

  return {
    async start(): Promise<void> {
      attendee = await getAttendeeSession()
      if (attendee) await pollJoined(false)
      if (deps.getSession()) await pollHosted()
      if (!timer) timer = setInterval(() => void tick(), POLL_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void tick()
      })
    },

    /** After sign-in or sign-out: whether the header says "Your room". */
    async refreshHosted(): Promise<void> {
      await pollHosted()
    },

    tick,

    view(): RoomView {
      const session = deps.getSession()
      return {
        section: joined
          ? {
              joined,
              justArrived,
              runError: deps.runError(),
              onRun: (prompt) => {
                justArrived.delete(prompt.id)
                void deps.insert(ROOM_RUN_KEY, prompt, () => {
                  if (attendee) void reportRoomRun(attendee.token, prompt.id)
                  if (joined) {
                    joined = {
                      ...joined,
                      prompts: joined.prompts.map((p) => (p.id === prompt.id ? { ...p, used: true } : p)),
                    }
                    if (deps.getMode() === 'list') void deps.redraw()
                  }
                })
              },
              onKeep: async () => {
                if (!joined) return
                const tab = await deps.toolService.createTab(joined.room.name)
                for (const p of joined.prompts) await deps.toolService.createButton(p.name, p.promptText, p.type, tab.id)
                deps.track('room_prompts_kept')
                deps.showTab(tab.id)
                deps.announce(`Kept ${joined.prompts.length} prompts in a new tab, ${joined.room.name}.`)
                await deps.redraw()
              },
              onLeave: async () => {
                if (!attendee || !joined) return
                const ok = window.confirm(
                  `Leave ${joined.room.name}? Its prompts will disappear from your sidebar unless you keep them first.`,
                )
                if (!ok) return
                const name = joined.room.name
                // Cleared here only once the server has deleted them, as the
                // privacy policy promises.
                if (!(await leaveRoom(attendee.token))) {
                  deps.announce('Could not leave the room. Check your connection and try again.')
                  window.alert('Could not leave the room. Check your connection and try again.')
                  return
                }
                deps.track('room_left')
                await dropAttendee(`You left ${name}.`)
                await deps.redraw()
              },
            }
          : null,

        join: {
          ...joinForm,
          signedIn: session !== null,
          onJoin: async (code, name) => {
            joinForm.code = code
            joinForm.name = name
            joinForm.busy = true
            joinForm.error = null
            await deps.redraw()
            const result = await joinRoom(code, name)
            joinForm.busy = false
            if (!result.ok) {
              joinForm.error = result.error
              deps.announce(result.error)
              await deps.redraw()
              return
            }
            attendee = { token: result.value.token, code: result.value.room.room.code, roomName: result.value.room.room.name }
            await setAttendeeSession(attendee)
            setJoined(result.value.room, false)
            joinForm.code = ''
            deps.track('room_joined')
            deps.setMode('list')
            deps.announce(`You joined ${result.value.room.room.name}.`)
            await deps.redraw()
          },
          onStartRoom: () => {
            deps.setMode('room-host')
            void deps.redraw()
            void pollHosted().then(() => deps.redraw())
          },
          onBack: () => {
            joinForm.error = null
            deps.setMode('list')
            void deps.redraw()
          },
        },

        host: {
          signedIn: session !== null,
          hosted,
          loading: !hostChecked,
          busy: host.busy,
          error: host.error,
          copied: host.copied,
          picks: hosted ? picks() : [],
          onSignIn: () => {
            deps.setMode('settings')
            void deps.redraw()
          },
          onCreate: (name) =>
            void hostAction({ action: 'create', name }, () => {
              deps.track('room_started')
              deps.announce(`Your room is open. Its code is ${hosted?.room.code ?? ''}.`)
            }),
          onSend: (data) =>
            void hostAction({ action: 'send', ...data }, () => {
              clearSendDraft()
              deps.track('room_prompt_pushed')
              deps.announce(`Sent ${data.name} to the room.`)
            }),
          onUnsend: (promptId) => void hostAction({ action: 'unsend', promptId }),
          onRemoveMember: (memberId, name) => {
            if (window.confirm(`Remove ${name} from the room?`)) void hostAction({ action: 'remove-member', memberId })
          },
          onProjector: () => {
            deps.track('room_projector_opened')
            void chrome.windows.create({
              url: chrome.runtime.getURL('src/sidepanel/index.html?projector=1'),
              type: 'popup',
              width: 1000,
              height: 700,
            })
          },
          onCopyLink: async () => {
            if (!hosted) return
            try {
              await navigator.clipboard.writeText(joinLink(hosted.room.code))
              host.copied = true
              deps.announce('Join link copied.')
              await deps.redraw()
              setTimeout(() => {
                host.copied = false
                if (deps.getMode() === 'room-host') void deps.redraw()
              }, 2500)
            } catch (error) {
              console.debug('[Claude Tools] could not copy the join link', error)
            }
          },
          onEnd: () => {
            if (!hosted) return
            const ok = window.confirm(
              `End ${hosted.room.name}? No one can join after this, and you can't send more prompts. Attendees keep what you sent until they leave.`,
            )
            if (ok) {
              void hostAction({ action: 'end' }, () => {
                deps.track('room_ended')
                deps.announce('The room has ended.')
              })
            }
          },
          onBack: () => {
            host.error = null
            deps.setMode('list')
            void deps.redraw()
          },
        },

        header: joined
          ? null
          : hosted
            ? {
                label: 'Your room',
                onClick: () => {
                  deps.setMode('room-host')
                  void deps.redraw()
                  void pollHosted().then((changed) => {
                    if (changed) void deps.redraw()
                  })
                },
              }
            : {
                label: 'Join room',
                onClick: () => {
                  if (!joinForm.name && session) joinForm.name = nameFromEmail(session.email)
                  deps.setMode('room-join')
                  void deps.redraw()
                },
              },
      }
    },

    /** Signing out ends trainer access on this device; an attendee stays. */
    onSignedOut(): void {
      hosted = null
      hostChecked = false
    },
  }
}

export type RoomController = ReturnType<typeof createRoomController>
