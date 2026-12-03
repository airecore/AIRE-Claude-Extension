import { parseUsageResponse } from '../shared/usage'
import type { UsageSnapshot } from '../shared/usage'

/** savedAt: when kept numbers were read (Gemini); absent for live ones. */
export type FetchUsageResult = { ok: true; usage: UsageSnapshot; savedAt?: number } | { ok: false }

function readCookie(name: string): string | null {
  // Some pages (sandboxed or opaque-origin frames) refuse cookie access
  // outright; treat that as "no cookie" rather than an uncaught error.
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  } catch {
    return null
  }
}

export async function fetchUsage(): Promise<FetchUsageResult> {
  const orgId = readCookie('lastActiveOrg')
  if (!orgId) {
    console.debug('[Claude Tools] no lastActiveOrg cookie found; cannot fetch usage')
    return { ok: false }
  }

  let response: Response
  try {
    response = await fetch(`https://claude.ai/api/organizations/${encodeURIComponent(orgId)}/usage`, {
      credentials: 'include',
    })
  } catch (error) {
    console.debug('[Claude Tools] usage fetch failed', error)
    return { ok: false }
  }

  if (!response.ok) {
    console.debug('[Claude Tools] usage endpoint returned status', response.status)
    return { ok: false }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    console.debug('[Claude Tools] usage response was not valid JSON', error)
    return { ok: false }
  }

  return { ok: true, usage: parseUsageResponse(body) }
}
