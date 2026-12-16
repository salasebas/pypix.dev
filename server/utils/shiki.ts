import { adjustLightTheme, escapeRawGt } from '#shared/code/shiki'
import type { HighlighterCore, LanguageInput } from 'shiki/core'

function grammar(load: LanguageInput, ...names: string[]) {
  return names.map(name => [name, load] as const)
}

const grammars = new Map([
  ...grammar(() => import('@shikijs/langs/javascript'), 'javascript', 'js', 'cjs', 'mjs'),
  ...grammar(() => import('@shikijs/langs/typescript'), 'typescript', 'ts', 'cts', 'mts'),
  ...grammar(() => import('@shikijs/langs/json'), 'json'),
  ...grammar(() => import('@shikijs/langs/jsonc'), 'jsonc'),
  ...grammar(() => import('@shikijs/langs/css'), 'css'),
  ...grammar(() => import('@shikijs/langs/html'), 'html'),
  ...grammar(() => import('@shikijs/langs/scss'), 'scss'),
  ...grammar(() => import('@shikijs/langs/less'), 'less'),
  ...grammar(
    () => import('@shikijs/langs/vue'),
    'html-derivative',
    'markdown-vue',
    'vue-directives',
    'vue-interpolations',
    'vue-sfc-style-variable-injection',
    'vue',
  ),
  ...grammar(() => import('@shikijs/langs/jsx'), 'jsx'),
  ...grammar(() => import('@shikijs/langs/tsx'), 'tsx'),
  ...grammar(() => import('@shikijs/langs/svelte'), 'postcss', 'svelte'),
  ...grammar(() => import('@shikijs/langs/astro'), 'astro'),
  ...grammar(() => import('@shikijs/langs/glimmer-js'), 'glimmer-js', 'gjs'),
  ...grammar(() => import('@shikijs/langs/glimmer-ts'), 'glimmer-ts', 'gts'),
  ...grammar(() => import('@shikijs/langs/bash'), 'shellscript', 'bash', 'sh', 'shell', 'zsh'),
  ...grammar(() => import('@shikijs/langs/yaml'), 'yaml', 'yml'),
  ...grammar(() => import('@shikijs/langs/toml'), 'toml'),
  ...grammar(() => import('@shikijs/langs/xml'), 'java', 'xml'),
  ...grammar(() => import('@shikijs/langs/markdown'), 'markdown', 'md'),
  ...grammar(() => import('@shikijs/langs/diff'), 'diff'),
  ...grammar(() => import('@shikijs/langs/sql'), 'sql'),
  ...grammar(() => import('@shikijs/langs/graphql'), 'graphql', 'gql'),
  ...grammar(() => import('@shikijs/langs/python'), 'python', 'py'),
  ...grammar(() => import('@shikijs/langs/rust'), 'rust', 'rs'),
  ...grammar(() => import('@shikijs/langs/go'), 'go'),
])

async function createHighlighter() {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
  ])
  return createHighlighterCore({
    themes: [
      import('@shikijs/themes/github-dark'),
      import('@shikijs/themes/github-light').then(t => adjustLightTheme(t.default)),
    ],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  })
}

let highlighterPromise: Promise<HighlighterCore> | undefined

export function getShikiHighlighter(): Promise<HighlighterCore>
export function getShikiHighlighter(languages: Iterable<string>): Promise<HighlighterCore | null>
export async function getShikiHighlighter(languages: Iterable<string> = grammars.keys()) {
  const requested = Array.from(languages).filter(lang => grammars.has(lang))
  if (!requested.length) return null

  highlighterPromise ??= createHighlighter().catch(error => {
    highlighterPromise = undefined
    throw error
  })

  const shiki = await highlighterPromise
  const loaded = shiki.getLoadedLanguages()
  const loaders = new Set<LanguageInput>()
  for (const language of requested) {
    const load = grammars.get(language)
    if (load && !loaded.includes(language)) loaders.add(load)
  }
  if (loaders.size) await shiki.loadLanguage(...loaders)
  return shiki
}

/**
 * Synchronously highlight a code block using an already-initialized highlighter.
 * Use this when you have already awaited getShikiHighlighter() and need to
 * highlight multiple blocks without async overhead (e.g., in marked renderers).
 *
 * @param shiki - The initialized Shiki highlighter instance
 * @param code - The code to highlight
 * @param language - The language identifier (e.g., 'typescript', 'bash')
 * @returns HTML string with syntax highlighting
 */
export function highlightCodeSync(
  shiki: HighlighterCore | null,
  code: string,
  language: string,
): string {
  if (shiki?.getLoadedLanguages().includes(language)) {
    try {
      let html = shiki.codeToHtml(code, {
        lang: language,
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: 'dark',
      })
      // Remove inline style from <pre> tag so CSS can control appearance
      html = html.replace(/<pre([^>]*) style="[^"]*"/, '<pre$1')
      // Shiki doesn't encode > in text content (e.g., arrow functions =>)
      // We need to encode them for HTML validation
      return escapeRawGt(html)
    } catch {
      // Fall back to plain
    }
  }

  // Plain code block for unknown languages
  const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<pre><code class="language-${language}">${escaped}</code></pre>\n`
}

/**
 * Highlight a code block with syntax highlighting (async convenience wrapper).
 * Initializes the highlighter if needed, then delegates to highlightCodeSync.
 *
 * @param code - The code to highlight
 * @param language - The language identifier (e.g., 'typescript', 'bash')
 * @returns HTML string with syntax highlighting
 */
export async function highlightCodeBlock(code: string, language: string): Promise<string> {
  const shiki = await getShikiHighlighter([language])
  return highlightCodeSync(shiki, code, language)
}

export { escapeRawGt }
