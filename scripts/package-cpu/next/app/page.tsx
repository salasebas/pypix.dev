export const dynamic = 'force-dynamic'

export default async function Page() {
  const url = process.env.README_URL
  if (!url) throw new Error('README_URL is required')
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`README request failed with status ${response.status}`)
  const data: unknown = await response.json()
  if (
    !data ||
    typeof data !== 'object' ||
    !('html' in data) ||
    typeof data.html !== 'string' ||
    !('payload' in data) ||
    typeof data.payload !== 'string'
  ) {
    throw new Error('Expected README html and payload strings')
  }

  return (
    <section id="readme">
      <article
        className="readme max-w-[70ch] lg:max-w-none px-1"
        dir="auto"
        dangerouslySetInnerHTML={{ __html: data.html }}
      />
      <script type="application/json" dangerouslySetInnerHTML={{ __html: data.payload }} />
    </section>
  )
}
