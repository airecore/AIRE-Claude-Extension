// Length limits on what admins can store. The extension's forms use the same
// numbers (maxLength), so people only meet these by calling the API directly.
export const MAX_NAME = 120
export const MAX_PROMPT_TEXT = 20000
export const MAX_INITIAL_INVITES = 100

/** Trimmed text of 1 to `max` characters, or null. */
export function requiredText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 && text.length <= max ? text : null
}

/** Whether this could be an email address at all (not whether it exists). */
export function looksLikeEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}
