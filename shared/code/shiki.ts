import type { ThemeRegistration } from 'shiki'

export function adjustLightTheme(theme: ThemeRegistration): ThemeRegistration {
  const replacements = {
    '#22863A': '#227436',
    '#E36209': '#BA4D02',
    '#D73A49': '#CD3443',
    '#B31D28': '#AC222F',
  }
  let themeString = JSON.stringify(theme)
  for (const [oldColor, newColor] of Object.entries(replacements)) {
    themeString = themeString.replaceAll(oldColor, newColor)
    themeString = themeString.replaceAll(oldColor.toLowerCase(), newColor)
    themeString = themeString.replaceAll(oldColor.toUpperCase(), newColor)
  }
  return JSON.parse(themeString)
}

/**
 * Escape raw > characters in HTML text content.
 * Shiki outputs > without encoding in constructs like arrow functions (=>).
 * This replaces > that appear in text content (after >) but not inside tags.
 *
 * @internal Exported for testing
 */
export function escapeRawGt(html: string): string {
  // Match > that appears after a closing tag or other > (i.e., in text content)
  // Pattern: after </...> or after >, match any > that isn't starting a tag
  return html.replace(/>([^<]*)/g, (match, textContent) => {
    // Encode any > in the text content portion
    const escapedText = textContent.replace(/>/g, '&gt;')
    return `>${escapedText}`
  })
}
