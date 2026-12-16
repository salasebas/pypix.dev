import { renderToString } from 'preact-render-to-string'

export function renderPage(html: string, payload: string) {
  return renderToString(
    <section id="readme">
      <article
        class="readme max-w-[70ch] lg:max-w-none px-1"
        dir="auto"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <script type="application/json" dangerouslySetInnerHTML={{ __html: payload }} />
    </section>,
  )
}
