import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClerkAuthAdapter } from '../../../src/shared/auth/clerk-auth-adapter'

// The sign-in window is stubbed: these check when a silent sign-in is
// attempted, and that signing out sticks.

let store: Record<string, unknown>
const launchWebAuthFlow = vi.fn()

beforeEach(() => {
  store = {}
  launchWebAuthFlow.mockReset()
  vi.stubGlobal('chrome', {
    identity: { launchWebAuthFlow, getRedirectURL: () => 'https://test.chromiumapp.org/' },
    storage: {
      local: {
        get: async (key: string) => (key in store ? { [key]: store[key] } : {}),
        set: async (items: Record<string, unknown>) => void Object.assign(store, items),
        remove: async (key: string) => void delete store[key],
      },
    },
  })
  vi.stubGlobal('fetch', async () =>
    Response.json({ sessionToken: 'new-token', email: 'a@b.com', expiresAt: '2099-01-01T00:00:00Z' }),
  )
})
afterEach(() => vi.unstubAllGlobals())

const expiringSession = () => ({ email: 'a@b.com', idToken: 'old', sessionToken: 'old', sessionExpiresAt: 1 })
const succeed = async ({ url }: { url: string }) =>
  `https://test.chromiumapp.org/?code=c&state=${new URL(url).searchParams.get('state')}`

describe('getValidToken', () => {
  it('never signs a signed-out person back in', async () => {
    launchWebAuthFlow.mockImplementation(succeed)
    expect(await new ClerkAuthAdapter().getValidToken()).toBeNull()
    expect(launchWebAuthFlow).not.toHaveBeenCalled()
    expect(store.authSession).toBeUndefined()
  })

  it('refreshes an expiring session once for callers at the same time', async () => {
    store.authSession = expiringSession()
    launchWebAuthFlow.mockImplementation(succeed)
    const adapter = new ClerkAuthAdapter()
    expect(await Promise.all([adapter.getValidToken(), adapter.getValidToken()])).toEqual(['new-token', 'new-token'])
    expect(launchWebAuthFlow).toHaveBeenCalledTimes(1)
  })

  it('stays signed out when sign-out happens during a refresh', async () => {
    store.authSession = expiringSession()
    const adapter = new ClerkAuthAdapter()
    launchWebAuthFlow.mockImplementation(async (details: { url: string }) => {
      await adapter.signOut()
      return succeed(details)
    })
    expect(await adapter.getValidToken()).toBeNull()
    expect(store.authSession).toBeUndefined()
  })
})
