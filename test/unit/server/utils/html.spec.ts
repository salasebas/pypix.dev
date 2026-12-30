import { describe, expect, it } from 'vitest'
import { escapeHtml } from '#server/utils/html'

describe('escapeHtml', () => {
  it('should escape < and >', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;')
  })

  it('should escape &', () => {
    expect(escapeHtml('foo & bar')).toBe('foo &amp; bar')
  })

  it('should escape quotes', () => {
    expect(escapeHtml('"hello"')).toBe('&quot;hello&quot;')
    expect(escapeHtml("'hello'")).toBe('&#39;hello&#39;')
  })

  it('should handle multiple special characters', () => {
    expect(escapeHtml('<a href="test?a=1&b=2">')).toBe(
      '&lt;a href=&quot;test?a=1&amp;b=2&quot;&gt;',
    )
  })

  it('should return empty string for empty input', () => {
    expect(escapeHtml('')).toBe('')
  })

  it('should not modify text without special characters', () => {
    expect(escapeHtml('hello world')).toBe('hello world')
  })
})
