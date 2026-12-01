import type { Page } from '@playwright/test'
import { API_BASE_URL } from '../src/shared/api-base'

// Extends E2E coverage past sign-in WITHOUT a real Clerk account or a live
// backend -- neither belongs in an automated test (real credentials to
// manage, a live org that could be mutated by a flaky run). Instead this
// stubs the two boundaries the extension's own code already isolates for
// exactly this reason: `chrome.identity.launchWebAuthFlow` (the OAuth
// popup) and `fetch` calls to the backend. Everything else -- the real
// ClerkAuthAdapter code, the real render.ts/SettingsPanel/
// ManageOrganisation/TeamSection rendering, the real chrome.storage.local
// session -- runs unmodified. This proves "does the UI do the right thing
// with what the backend returns", which is exactly the class of bug this
// project hit repeatedly (shared tabs not showing, org data mismatches).
// It does NOT prove Clerk or the live backend themselves work -- that
// still needs docs/qa-checklist.md against the real deployment.

export interface OrgScenario {
  email: string
  /** Exact JSON body POST /api/org-session would return. */
  orgSession: unknown
  /** Exact JSON body GET /api/org-prompts would return (snake_case, as
   * the real backend sends it -- see org-prompts.ts). */
  orgPrompts?: unknown
  members?: unknown[]
  analytics?: unknown
  usageSnapshots?: unknown[]
  /** Returned by POST /api/org-session { action: 'accept-invite' }; after
   * that, plain org-session calls return it too (the invite is accepted). */
  acceptedSession?: unknown
  /** Returned by POST /api/org-onboarding; after that, org-session
   * returns `sessionAfterOnboarding` (if given). */
  onboardingResult?: unknown
  sessionAfterOnboarding?: unknown
  /** Filled in by the mock: every QA event the extension sent. */
  qaEvents?: { name: string; kind: string; source: string; props?: Record<string, unknown> }[]
  /** Filled in by the mock: every feedback body the extension sent. */
  qaFeedback?: Record<string, unknown>[]
  /** Training rooms. `hosted` is what GET /api/rooms returns (null: no
   * room); the mock applies create/send/unsend/remove-member/end to it.
   * `attendee` is what GET /api/room returns; join answers with it for the
   * code AIRE-7K2QX and 404s any other code. Tests change either to play
   * the other side of the room. */
  rooms?: {
    hosted?: RoomBody | null
    attendee?: AttendeeBody
    /** Filled in by the mock: every POST body to /api/room and /api/rooms. */
    posts?: Record<string, unknown>[]
  }
}

export interface RoomBody {
  room: { id: string; code: string; name: string; expiresAt: string }
  members: { id: string; name: string; joinedAt: string; present: boolean }[]
  prompts: { id: string; name: string; promptText: string; type: string; sentAt: string; usedBy: number }[]
}

export interface AttendeeBody {
  room: { code: string; name: string; live: boolean; expiresAt: string }
  you: { id: string; name: string }
  prompts: { id: string; name: string; promptText: string; type: string; sentAt: string; used: boolean }[]
}

export const MOCK_ROOM_CODE = 'AIRE-7K2QX'

const FAR_FUTURE = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()

export async function mockClerkAndBackend(page: Page, scenario: OrgScenario): Promise<void> {
  // Runs before any page script, so ClerkAuthAdapter always sees this
  // version of the API, never the real one. Reads `state` back out of the
  // authorize URL the app itself built, so the extension's own
  // state-mismatch check (a real anti-CSRF measure) still passes.
  await page.addInitScript(() => {
    const realGetRedirectURL = chrome.identity.getRedirectURL.bind(chrome.identity)
    chrome.identity.launchWebAuthFlow = (details: { url: string }) => {
      const state = new URL(details.url).searchParams.get('state') ?? ''
      return Promise.resolve(`${realGetRedirectURL()}?code=mock-code&state=${encodeURIComponent(state)}`)
    }
  })

  await page.route(`${API_BASE_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url())
    switch (pathname) {
      case '/api/auth/session':
        return route.fulfill({
          json: { sessionToken: 'mock-session-token', email: scenario.email, expiresAt: FAR_FUTURE },
        })
      case '/api/org-session': {
        // DELETE = leave / decline / cancel; the real server answers 204.
        if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 })
        const body = route.request().postData()
        if (body && body.includes('accept-invite') && scenario.acceptedSession) {
          scenario.orgSession = scenario.acceptedSession
        }
        return route.fulfill({ json: scenario.orgSession })
      }
      case '/api/org-prompts':
        return route.fulfill({ json: scenario.orgPrompts ?? { org: null, tabs: [], prompts: [] } })
      case '/api/org-members':
        return route.fulfill({ json: { members: scenario.members ?? [] } })
      case '/api/org-analytics':
        return route.fulfill({ json: scenario.analytics ?? { topPrompts: [], perMember: [], dailyRuns: [] } })
      case '/api/org-onboarding':
        if (scenario.sessionAfterOnboarding) scenario.orgSession = scenario.sessionAfterOnboarding
        return route.fulfill({ json: scenario.onboardingResult ?? {} })
      case '/api/qa-events': {
        const body = route.request().postDataJSON() as { events?: OrgScenario['qaEvents'] }
        ;(scenario.qaEvents ??= []).push(...(body.events ?? []))
        return route.fulfill({ status: 204 })
      }
      case '/api/qa-feedback':
        ;(scenario.qaFeedback ??= []).push(route.request().postDataJSON() as Record<string, unknown>)
        return route.fulfill({ status: 201, json: { id: 'fb-12345678-mock', issueUrl: null } })
      case '/api/org-usage':
        return route.fulfill({ json: { snapshots: scenario.usageSnapshots ?? [] } })
      case '/api/rooms':
        return route.fulfill(hostRoute(scenario, route.request().method(), route.request().postDataJSON()))
      case '/api/room':
        return route.fulfill(attendeeRoute(scenario, route.request().method(), route.request().postDataJSON()))
      default:
        // org-tabs / org-members / org-prompts writes, prompt-run,
        // usage-report: every write in this app is a 204 with no body.
        return route.fulfill({ status: 204 })
    }
  })
}

let roomPromptSeq = 0

function hostRoute(scenario: OrgScenario, method: string, body: Record<string, unknown> | null) {
  const rooms = (scenario.rooms ??= {})
  if (method === 'GET') return { json: rooms.hosted ?? { room: null } }
  ;(rooms.posts ??= []).push(body ?? {})
  const hosted = rooms.hosted
  switch (body?.action) {
    case 'create':
      rooms.hosted = {
        room: { id: 'room-1', code: MOCK_ROOM_CODE, name: String(body.name), expiresAt: new Date(Date.now() + 864e5).toISOString() },
        members: [],
        prompts: [],
      }
      return { status: 201, json: rooms.hosted }
    case 'end':
      rooms.hosted = null
      return { json: { room: null } }
  }
  if (!hosted) return { status: 404, json: { error: 'You have no open training room.' } }
  if (body?.action === 'send') {
    hosted.prompts.push({
      id: `sent-${++roomPromptSeq}`,
      name: String(body.name),
      promptText: String(body.promptText),
      type: String(body.type),
      sentAt: new Date().toISOString(),
      usedBy: 0,
    })
  } else if (body?.action === 'unsend') {
    hosted.prompts = hosted.prompts.filter((p) => p.id !== body.promptId)
  } else if (body?.action === 'remove-member') {
    hosted.members = hosted.members.filter((m) => m.id !== body.memberId)
  }
  return { json: hosted }
}

function attendeeRoute(scenario: OrgScenario, method: string, body: Record<string, unknown> | null) {
  const rooms = (scenario.rooms ??= {})
  if (method === 'POST') (rooms.posts ??= []).push(body ?? {})
  if (method === 'POST' && body?.action === 'join') {
    const code = String(body.code).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^AIRE/, '')
    if (`AIRE-${code}` !== MOCK_ROOM_CODE || !rooms.attendee) {
      return { status: 404, json: { error: 'No open room has that code. Check it and try again.' } }
    }
    rooms.attendee.you.name = String(body.name)
    return { status: 201, json: { token: `room_${'a'.repeat(64)}`, ...rooms.attendee } }
  }
  if (!rooms.attendee) return { status: 404, json: { error: 'gone' } }
  if (method === 'GET') return { json: rooms.attendee }
  if (body?.action === 'leave') rooms.attendee = undefined
  return { status: 204 }
}
