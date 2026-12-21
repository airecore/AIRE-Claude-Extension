import { describe, expect, it } from 'vitest'
import { looksLikeEmail, requiredText } from './limits'

describe('requiredText', () => {
  it('trims, and accepts text up to the limit', () => {
    expect(requiredText('  hi ', 5)).toBe('hi')
    expect(requiredText('12345', 5)).toBe('12345')
  })

  it('rejects empty, too long and non-text values', () => {
    expect(requiredText('   ', 5)).toBeNull()
    expect(requiredText('123456', 5)).toBeNull()
    expect(requiredText(undefined, 5)).toBeNull()
    expect(requiredText({}, 5)).toBeNull()
  })
})

describe('looksLikeEmail', () => {
  it('accepts addresses and rejects anything else', () => {
    expect(looksLikeEmail('a@b.com')).toBe(true)
    expect(looksLikeEmail('a@b')).toBe(false)
    expect(looksLikeEmail('a b@c.com')).toBe(false)
    expect(looksLikeEmail(`${'a'.repeat(260)}@b.com`)).toBe(false)
  })
})
