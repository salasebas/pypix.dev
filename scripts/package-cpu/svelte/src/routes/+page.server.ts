export const csr = import.meta.env.DEV || import.meta.env.MODE !== 'fast'

export async function load() {
  const url = process.env.README_URL
  if (!url) throw new Error('README_URL is required')
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`README request failed with ${response.status}`)
  const data: unknown = await response.json()
  if (
    !data ||
    typeof data !== 'object' ||
    !('html' in data) ||
    typeof data.html !== 'string' ||
    !('payload' in data) ||
    typeof data.payload !== 'string'
  ) {
    throw new Error('Invalid README response')
  }
  return { html: data.html, payload: data.payload }
}
