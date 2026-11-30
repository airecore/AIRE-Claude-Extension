// Whether this member's usage levels are reported to their organisation's
// admins. On by default for members (joining says so up front); a member
// can turn it off in Settings. Stored per browser.

const KEY = 'aire.shareUsage'

/** What joining shares, said wherever someone joins or can turn it off. */
export const USAGE_SHARING_NOTICE =
  'Your admins see how much of each AI site’s usage limit you’ve used (percentages only, never your chats). You can turn this off in Settings.'

export async function isUsageSharingOn(): Promise<boolean> {
  const stored = (await chrome.storage.local.get(KEY))[KEY]
  return stored !== false
}

export async function setUsageSharing(on: boolean): Promise<void> {
  await chrome.storage.local.set({ [KEY]: on })
}
