import { renderToStaticMarkup, renderToString } from 'react-dom/server'

const render = import.meta.env.MODE === 'fast' ? renderToStaticMarkup : renderToString

export function renderPage(html: string, payload: string) {
  return render(
    <section id="readme">
      <article
        className="readme max-w-[70ch] lg:max-w-none px-1"
        dir="auto"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <script type="application/json" dangerouslySetInnerHTML={{ __html: payload }} />
    </section>,
  )
}
