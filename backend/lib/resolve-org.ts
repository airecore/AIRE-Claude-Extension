export interface OrgRecord {
  id: string
  domain: string
}

const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'protonmail.com',
  'proton.me',
  'pm.me',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'zoho.com',
  'mail.com',
  'fastmail.com',
  'fastmail.fm',
  'hey.com',
  'tutanota.com',
  'tuta.com',
  'yandex.com',
  'mac.com',
  'ymail.com',
  'rocketmail.com',
  // Regional versions of the same services.
  'outlook.com.au',
  'hotmail.com.au',
  'hotmail.co.uk',
  'hotmail.co.nz',
  'live.com.au',
  'live.co.uk',
  'yahoo.com.au',
  'yahoo.co.uk',
  'yahoo.co.nz',
  'yahoo.co.in',
  'yahoo.ca',
  // Internet providers.
  'bigpond.com',
  'bigpond.net.au',
  'telstra.com',
  'optusnet.com.au',
  'iinet.net.au',
  'internode.on.net',
  'tpg.com.au',
  'westnet.com.au',
  'dodo.com.au',
  'xtra.co.nz',
  'btinternet.com',
  'sky.com',
  'comcast.net',
  'verizon.net',
  'att.net',
  'qq.com',
  '163.com',
])

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain.toLowerCase())
}

export function resolveOrgId(email: string, orgs: OrgRecord[]): string | null {
  const atIndex = email.lastIndexOf('@')
  if (atIndex === -1 || atIndex === email.length - 1) return null

  const domain = email.slice(atIndex + 1).toLowerCase()
  const match = orgs.find((org) => org.domain.toLowerCase() === domain)
  return match ? match.id : null
}
