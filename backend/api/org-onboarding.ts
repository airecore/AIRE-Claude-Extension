import { randomUUID } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { neon } from '@neondatabase/serverless'
import { resolveEmail } from '../lib/resolve-email.js'
import { resolveOrgId, isPublicEmailDomain, type OrgRecord } from '../lib/resolve-org.js'
import { checkRateLimit, clientIp } from '../lib/rate-limit.js'
import { resolveAnyMembership } from '../lib/resolve-membership.js'
import { MAX_INITIAL_INVITES, MAX_NAME, looksLikeEmail, requiredText } from '../lib/limits.js'

const sql = neon(process.env.DATABASE_URL ?? '')

interface OrgRow extends OrgRecord {
  name: string
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' })
    return
  }

  const email = await resolveEmail(req.headers.authorization)
  if (!email) {
    res.status(401).json({ error: 'invalid token' })
    return
  }

  // Tight: creating organisations is rare and each one is a lasting side
  // effect. Key on both IP and email so neither axis alone can spray.
  const rlKey = `org-onboarding:${clientIp(req.headers['x-forwarded-for'])}:${email.toLowerCase()}`
  const limit = await checkRateLimit(sql, rlKey, 6, 60)
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfter))
    res.status(429).json({ error: 'too many requests' })
    return
  }

  const body = (req.body ?? {}) as { orgName?: unknown; initialMemberEmails?: unknown }
  const orgName = requiredText(body.orgName, MAX_NAME)
  if (!orgName) {
    res.status(400).json({ error: `orgName must be 1 to ${MAX_NAME} characters` })
    return
  }
  const initialMemberEmails = Array.isArray(body.initialMemberEmails)
    ? body.initialMemberEmails
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => looksLikeEmail(e) && e !== email.toLowerCase())
    : []
  if (initialMemberEmails.length > MAX_INITIAL_INVITES) {
    res.status(400).json({ error: `invite at most ${MAX_INITIAL_INVITES} people at once` })
    return
  }

  const atIndex = email.lastIndexOf('@')
  if (atIndex === -1 || atIndex === email.length - 1) {
    res.status(400).json({ error: 'invalid email' })
    return
  }
  const domain = email.slice(atIndex + 1).toLowerCase()

  try {
    const [orgs, membership] = await Promise.all([
      sql`SELECT id, name, domain FROM organizations` as unknown as Promise<OrgRow[]>,
      // Shared with org-session.ts so this "are you already in an org?"
      // check resolves to the exact same org the session does.
      resolveAnyMembership(sql, email),
    ])

    // Any membership row at all (active, invited, or a join request) means
    // they should act on that first -- accept/decline the invite, or leave.
    if (membership) {
      res.status(409).json({ error: 'already a member of an organization' })
      return
    }

    // One organisation per real company domain: if the caller's company
    // already has one, creating another would split the team, so this
    // sends that organisation a join request for an admin to approve
    // instead. Public domains (gmail.com, ...) never match each other.
    // Not a hard database guarantee (no unique constraint backs it, since
    // public domains must never be deduplicated this way) -- an extremely
    // tight simultaneous race could still create two organizations for the
    // same brand-new domain. Accepted, low-probability edge case.
    if (!isPublicEmailDomain(domain)) {
      const raceOrgId = resolveOrgId(email, orgs)
      if (raceOrgId) {
        await sql`
          INSERT INTO org_members (org_id, email, role, status)
          VALUES (${raceOrgId}, ${email.toLowerCase()}, 'member', 'pending')
          ON CONFLICT (org_id, lower(email)) DO NOTHING
        `
        const org = orgs.find((candidate) => candidate.id === raceOrgId)
        res.status(200).json({ outcome: 'joined_existing', org: { id: raceOrgId, name: org?.name ?? '' } })
        return
      }
    }

    // All or nothing: an organisation left without its admin would lock
    // everyone at that company's domain out of creating one.
    //
    // org_members is uniquely indexed on (org_id, lower(email)) and every
    // read compares with lower(email) -- so every write stores the
    // lowercased form, including the director's own row from the token.
    //
    // Every org needs at least one shared tab -- the Manage Organisation UI
    // and the prompt-tab picker assume one exists, and shared prompts are
    // always filed under a tab.
    //
    // Invited emails go in as `invited`: each person accepts (or declines)
    // on their next sign-in. Adding them straight to `active` would let
    // anyone who can reach onboarding (any public-domain sign-in can)
    // pre-seed a stranger's address into an org they control and read their
    // reported usage and run counts. An invited row exposes none of that
    // (every member read requires status = 'active').
    const orgId = randomUUID()
    await sql.transaction([
      sql`SELECT set_config('app.current_org_id', ${orgId}, true)`,
      sql`INSERT INTO organizations (id, name, domain) VALUES (${orgId}, ${orgName}, ${domain})`,
      sql`
        INSERT INTO org_members (org_id, email, role, status)
        VALUES (${orgId}, ${email.toLowerCase()}, 'director', 'active')
      `,
      sql`INSERT INTO org_tabs (org_id, name, sort_order) VALUES (${orgId}, 'General', 0)`,
      ...initialMemberEmails.map(
        (memberEmail) => sql`
          INSERT INTO org_members (org_id, email, role, status, invited_by)
          VALUES (${orgId}, ${memberEmail}, 'member', 'invited', ${email})
          ON CONFLICT (org_id, lower(email)) DO NOTHING
        `,
      ),
    ])

    res.status(200).json({ outcome: 'created', org: { id: orgId, name: orgName }, role: 'director' })
  } catch (error) {
    console.error('[org-onboarding] database query failed', error)
    res.status(500).json({ error: 'internal error' })
  }
}
