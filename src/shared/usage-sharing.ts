// Whether this member's usage levels are reported to their organisation's
// admins. On by default for members (joining says so up front); a member
// can turn it off in Settings. Stored per browser.

const KEY = 'aire.shareUsage'

/** The whole usage feature (the box on the chat sites, and sharing usage
 * levels with admins) is off unless built with AIRE_USAGE=1. */
export const USAGE_ENABLED = typeof __AIRE_USAGE__ !== 'undefined' && __AIRE_USAGE__ === true

/** What joining shares, said wherever someone joins. */
export const USAGE_SHARING_NOTICE = USAGE_ENABLED
  ? 'Your admins see how often you use each shared prompt, and how much of each AI site’s usage limit you’ve used (percentages only). They never see your chats. You can turn usage limits off in Settings.'
  : 'Your admins see how often you use each shared prompt, never your chats.'

export async function isUsageSharingOn(): Promise<boolean> {
  const stored = (await chrome.storage.local.get(KEY))[KEY]
  return stored !== false
}

export async function setUsageSharing(on: boolean): Promise<void> {
  await chrome.storage.local.set({ [KEY]: on })
}
