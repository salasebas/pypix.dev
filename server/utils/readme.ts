import type { ReadmeResponse, TocItem } from '#shared/types/readme'
import type { Tokens } from 'marked'
import matter from 'gray-matter'
import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { hasProtocol } from 'ufo'
import {
  convertBlobOrFileToRawUrl,
  getProviderConfig,
  type RepositoryInfo,
} from '#shared/utils/git-providers'
import { decodeHtmlEntities, stripHtmlTags } from '#shared/utils/html'
import { convertToEmoji } from '#shared/utils/emoji'
import { isAllowedImageUrl, toProxiedImageUrl } from '#server/utils/image-proxy'

import { getShikiHighlighter, highlightCodeSync } from './shiki'
import { escapeHtml } from './html'

/**
 * Playground provider configuration
 */
interface PlaygroundProvider {
  id: string // Provider identifier
  name: string
  domains: string[] // Associated domains
  paths?: string[]
  icon?: string // Provider icon name
}

/**
 * Known playground/demo providers
 */
const PLAYGROUND_PROVIDERS: PlaygroundProvider[] = [
  {
    id: 'stackblitz',
    name: 'StackBlitz',
    domains: ['stackblitz.com', 'stackblitz.io'],
    icon: 'stackblitz',
  },
  {
    id: 'codesandbox',
    name: 'CodeSandbox',
    domains: ['codesandbox.io', 'githubbox.com', 'csb.app'],
    icon: 'codesandbox',
  },
  {
    id: 'codepen',
    name: 'CodePen',
    domains: ['codepen.io'],
    icon: 'codepen',
  },
  {
    id: 'jsfiddle',
    name: 'JSFiddle',
    domains: ['jsfiddle.net'],
    icon: 'jsfiddle',
  },
  {
    id: 'replit',
    name: 'Replit',
    domains: ['repl.it', 'replit.com'],
    icon: 'replit',
  },
  {
    id: 'gitpod',
    name: 'Gitpod',
    domains: ['gitpod.io'],
    icon: 'gitpod',
  },
  {
    id: 'vue-playground',
    name: 'Vue Playground',
    domains: ['play.vuejs.org', 'sfc.vuejs.org'],
    icon: 'vue',
  },
  {
    id: 'nuxt-new',
    name: 'Nuxt Starter',
    domains: ['nuxt.new'],
    icon: 'nuxt',
  },
  {
    id: 'vite-new',
    name: 'Vite Starter',
    domains: ['vite.new'],
    icon: 'vite',
  },
  {
    id: 'typescript-playground',
    name: 'TypeScript Playground',
    domains: ['typescriptlang.org'],
    paths: ['/play'],
    icon: 'typescript',
  },
  {
    id: 'solid-playground',
    name: 'Solid Playground',
    domains: ['playground.solidjs.com'],
    icon: 'solid',
  },
  {
    id: 'svelte-playground',
    name: 'Svelte Playground',
    domains: ['svelte.dev'],
    paths: ['/repl', '/playground'],
    icon: 'svelte',
  },
  {
    id: 'tailwind-playground',
    name: 'Tailwind Play',
    domains: ['play.tailwindcss.com'],
    icon: 'tailwindcss',
  },
  {
    id: 'marko-playground',
    name: 'Marko Playground',
    domains: ['markojs.com'],
    paths: ['/playground'],
    icon: 'marko',
  },
]

/**
 * Check if a URL is a playground link and return provider info
 */
function matchPlaygroundProvider(url: string): PlaygroundProvider | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const hostname = parsed.hostname.toLowerCase()

    for (const provider of PLAYGROUND_PROVIDERS) {
      for (const domain of provider.domains) {
        if (
          (hostname === domain || hostname.endsWith(`.${domain}`)) &&
          (!provider.paths || provider.paths.some(path => parsed.pathname.startsWith(path)))
        ) {
          return provider
        }
      }
    }
  } catch {
    // Invalid URL
  }
  return null
}

// allow h1-h6, but replace h1-h2 later since we shift README headings down by 2 levels
// (page h1 = package name, h2 = "Readme" section, so README h1 → h3)
const ALLOWED_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'dl',
  'dt',
  'dd',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'a',
  'strong',
  'em',
  'del',
  's',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
  'picture',
  'source',
  'details',
  'summary',
  'div',
  'span',
  'sup',
  'sub',
  'kbd',
  'mark',
  'button',
]

const LITERAL_TAGS = new Set(['pre', 'code', 'kbd'])

const ALLOWED_ATTR: Record<string, string[]> = {
  '*': ['id'], // Allow id on all tags
  'a': ['href', 'title', 'target', 'rel'],
  'img': ['src', 'alt', 'title', 'width', 'height'],
  'source': ['src', 'srcset', 'type', 'media'],
  'button': ['class', 'title', 'type', 'aria-label', 'data-copy'],
  'th': ['colspan', 'rowspan', 'valign', 'width', 'scope'],
  'td': ['colspan', 'rowspan', 'valign', 'width'],
  'h3': ['data-level'],
  'h4': ['data-level'],
  'h5': ['data-level'],
  'h6': ['data-level'],
  'blockquote': ['data-callout'],
  'details': ['open'],
  'code': ['class'],
  'pre': ['class', 'tabindex'],
  'span': ['class', 'style'],
  'div': ['class'],
  'p': [],
}

/**
 * Generate a GitHub-style slug from heading text.
 * - Convert to lowercase
 * - Remove HTML tags
 * - Replace spaces with hyphens
 * - Remove special characters (keep alphanumeric, hyphens, underscores)
 * - Collapse multiple hyphens
 */
function slugify(text: string): string {
  return decodeHtmlEntities(stripHtmlTags(text))
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-') // Spaces to hyphens
    .replace(/[^\w\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff-]/g, '') // Keep alphanumeric, CJK, hyphens
    .replace(/-+/g, '-') // Collapse multiple hyphens
    .replace(/^-|-$/g, '') // Trim leading/trailing hyphens
}

function getHeadingPlainText(text: string): string {
  return decodeHtmlEntities(stripHtmlTags(text).trim())
}

function getHeadingSlugSource(text: string): string {
  return stripHtmlTags(text).trim()
}

/**
 * Lazy ATX heading extension for marked: allows headings without a space after `#`.
 *
 * Reimplements the behavior of markdown-it-lazy-headers
 * (https://npmx.dev/package/markdown-it-lazy-headers), which is used by npm's own markdown renderer
 * marky-markdown (https://npmx.dev/package/marky-markdown).
 *
 * CommonMark requires a space after # for ATX headings, but many READMEs in the npm registry omit
 * this space. This extension allows marked to parse these headings the same way npm does.
 */
marked.use({
  tokenizer: {
    heading(src: string) {
      // Only match headings where `#` is immediately followed by non-whitespace, non-`#` content.
      // Normal headings (with space) return false to fall through to marked's default tokenizer.
      const match = /^ {0,3}(#{1,6})([^\s#][^\n]*)(?:\n+|$)/.exec(src)
      if (!match) return false

      let text = match[2]!.trim()

      // Strip trailing # characters only if preceded by a space (CommonMark behavior).
      // e.g., "#heading ##" → "heading", but "#heading#" stays as "heading#"
      if (text.endsWith('#')) {
        const stripped = text.replace(/#+$/, '')
        if (!stripped || stripped.endsWith(' ')) {
          text = stripped.trim()
        }
      }

      return {
        type: 'heading' as const,
        raw: match[0]!,
        depth: match[1]!.length as number,
        text,
        tokens: this.lexer.inline(text),
      }
    },
  },
})

/** These path on npmjs.com don't belong to packages or search, so we shouldn't try to replace them with npmx.dev urls */
const reservedPathsNpmJs = [
  'products',
  'login',
  'signup',
  'advisories',
  'blog',
  'about',
  'press',
  'policies',
]

const npmJsHosts = new Set(['www.npmjs.com', 'npmjs.com', 'www.npmjs.org', 'npmjs.org'])

const USER_CONTENT_PREFIX = 'user-content-'

function withUserContentPrefix(value: string): string {
  return value.startsWith(USER_CONTENT_PREFIX) ? value : `${USER_CONTENT_PREFIX}${value}`
}

function toUserContentId(value: string): string {
  return `${USER_CONTENT_PREFIX}${value}`
}

function toUserContentHash(value: string): string {
  return `#${withUserContentPrefix(value)}`
}

function decodeHashFragment(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const isNpmJsUrlThatCanBeRedirected = (url: URL) => {
  if (!npmJsHosts.has(url.host)) {
    return false
  }

  if (
    url.pathname === '/' ||
    reservedPathsNpmJs.some(path => url.pathname.startsWith(`/${path}`))
  ) {
    return false
  }

  return true
}

function resolveUrl(
  url: string,
  kind: 'link' | 'image',
  npmPackageName?: string,
  repoInfo?: RepositoryInfo,
): string {
  url = url.trim()
  if (!url) return url
  if (url.startsWith('#')) {
    // Prefix anchor links to match heading IDs (avoids collision with page IDs)
    // Normalize markdown-style heading fragments to the same slug format used
    // for generated README heading IDs, but leave already-prefixed values as-is.
    const fragment = url.slice(1)
    if (!fragment) {
      return '#'
    }
    if (fragment.startsWith(USER_CONTENT_PREFIX)) {
      return `#${fragment}`
    }

    const normalizedFragment = slugify(decodeHashFragment(fragment))
    return toUserContentHash(normalizedFragment || fragment)
  }
  if (hasProtocol(url, { acceptRelative: true })) {
    const parsed = URL.parse(url)
    if (
      parsed &&
      ['http:', 'https:'].includes(parsed.protocol) &&
      isNpmJsUrlThatCanBeRedirected(parsed)
    ) {
      return parsed.pathname + parsed.search + parsed.hash
    }
    return url
  }

  const isMarkdownFile = /\.md$/i.test(url.split(/[?#]/, 1)[0] ?? '')
  if (repoInfo) {
    const directory = repoInfo.directory ? `${repoInfo.directory}/` : ''
    const path = URL.parse(url, `https://repository.invalid/${directory}`)
    if (!path) return ''
    let base = repoInfo.rawBaseUrl
    if (kind === 'link' && isMarkdownFile) base = repoInfo.blobBaseUrl
    if (kind === 'link' && path.pathname.endsWith('/'))
      base = repoInfo.treeBaseUrl ?? repoInfo.blobBaseUrl
    return base + path.pathname + path.search + path.hash
  }
  if (!npmPackageName || isMarkdownFile || url.startsWith('/')) return url
  return `https://cdn.jsdelivr.net/npm/${npmPackageName}/${url.replace(/^\.\//, '')}`
}

// Helper to prefix id attributes with 'user-content-'
function prefixId(tagName: string, attribs: sanitizeHtml.Attributes) {
  if (attribs.id) {
    attribs.id = withUserContentPrefix(attribs.id)
  }
  return { tagName, attribs }
}

function removeNestedAnchors(html: string): string {
  const anchorTagPattern = /<\/?a\b[^>]*>/gi
  const anchorStack: Array<'a' | 'span'> = []
  let result = ''
  let lastIndex = 0

  for (const match of html.matchAll(anchorTagPattern)) {
    const tag = match[0]
    const index = match.index ?? 0
    result += html.slice(lastIndex, index)

    if (/^<a\b/i.test(tag)) {
      if (anchorStack.length > 0) {
        result += '<span>'
        anchorStack.push('span')
      } else {
        result += tag
        anchorStack.push('a')
      }
    } else {
      const activeTag = anchorStack.pop()
      result += activeTag === 'span' ? '</span>' : '</a>'
    }

    lastIndex = index + tag.length
  }

  return result + html.slice(lastIndex)
}

// README h1 always becomes h3
// For deeper levels, ensure sequential order
// Don't allow jumping more than 1 level deeper than previous
function calculateSemanticDepth(depth: number, lastSemanticLevel: number) {
  if (depth === 1) return 3
  const maxAllowed = Math.min(lastSemanticLevel + 1, 6)
  return Math.min(depth + 2, maxAllowed)
}

/**
 * Render YAML frontmatter as a GitHub-style key-value table.
 */
function renderFrontmatterTable(data: Record<string, unknown>): string {
  const entries = Object.entries(data)
  if (entries.length === 0) return ''

  const rows = entries
    .map(([key, value]) => {
      const displayValue =
        typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')
      return `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(displayValue)}</td></tr>`
    })
    .join('\n')
  return `<table><thead><tr><th scope="col">Key</th><th scope="col">Value</th></tr></thead><tbody>\n${rows}\n</tbody></table>\n`
}

export async function renderReadmeHtml(
  content: string,
  npmPackageName?: string,
  repoInfo?: RepositoryInfo,
): Promise<ReadmeResponse> {
  if (!content) return { html: '', playgroundLinks: [], toc: [] }

  // Parse and strip YAML frontmatter, render as table if present
  let markdownBody = content
  let frontmatterHtml = ''
  try {
    const { data, content: body } = matter(content)
    if (data && Object.keys(data).length > 0) {
      frontmatterHtml = renderFrontmatterTable(data)
      markdownBody = body
    }
  } catch {
    // If frontmatter parsing fails, render the full content as-is
  }

  const renderer = new marked.Renderer()

  // Collect playground links during parsing
  const collectedLinks: PlaygroundLink[] = []
  const seenUrls = new Set<string>()

  // Collect table of contents items during parsing
  const toc: TocItem[] = []

  // Track used heading slugs to handle duplicates (GitHub-style: foo, foo-1, foo-2)
  const usedSlugs = new Map<string, number>()

  // Track heading hierarchy to ensure sequential order for accessibility
  // Page h1 = package name, h2 = "Readme" section heading
  // So README starts at h3, and we ensure no levels are skipped
  // Visual styling preserved via data-level attribute (original depth)
  let lastSemanticLevel = 2 // Start after h2 (the "Readme" section heading)

  // Shared heading processing for both markdown and HTML headings
  function processHeading(
    depth: number,
    displayHtml: string,
    plainText: string,
    slugSource: string,
    preservedAttrs = '',
  ) {
    const semanticLevel = calculateSemanticDepth(depth, lastSemanticLevel)
    lastSemanticLevel = semanticLevel

    let slug = slugify(slugSource)
    if (!slug) slug = 'heading'

    const count = usedSlugs.get(slug) ?? 0
    usedSlugs.set(slug, count + 1)
    const uniqueSlug = count === 0 ? slug : `${slug}-${count}`
    const id = toUserContentId(uniqueSlug)

    if (plainText) {
      toc.push({ text: plainText, id, depth })
    }

    // The browser doesn't support anchors within anchors and automatically extracts them from each other,
    // causing a hydration error. To prevent this from happening in such cases, we use the anchor separately
    if (/<a\b/i.test(displayHtml)) {
      return `<h${semanticLevel} id="${id}" data-level="${depth}"${preservedAttrs}>${displayHtml}<a href="#${id}"></a></h${semanticLevel}>\n`
    }

    return `<h${semanticLevel} id="${id}" data-level="${depth}"${preservedAttrs}><a href="#${id}">${displayHtml}</a></h${semanticLevel}>\n`
  }

  const anchorTokenRegex = /^<a(?:\s.+)?\/?>$/
  renderer.heading = function ({ tokens, depth }: Tokens.Heading) {
    const isAnchorHeading =
      anchorTokenRegex.test(tokens[0]?.raw ?? '') && tokens[tokens.length - 1]?.raw === '</a>'

    // for anchor headings, we will ignore user-added id and add our own
    const tokensWithoutAnchor = isAnchorHeading ? tokens.slice(1, -1) : tokens
    const displayHtml = this.parser.parseInline(tokensWithoutAnchor)
    const plainText = getHeadingPlainText(displayHtml)
    const slugSource = getHeadingSlugSource(displayHtml)
    return processHeading(depth, displayHtml, plainText, slugSource)
  }

  // Intercept HTML headings so they get id, TOC entry, and correct semantic level.
  // Also intercept raw HTML <a> tags so playground links are collected in the same pass.
  const htmlHeadingRe = /<h([1-6])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi
  renderer.html = function ({ text }: Tokens.HTML) {
    const result = text.replace(htmlHeadingRe, (_, level, _attrs, inner) => {
      const depth = parseInt(level)
      const plainText = getHeadingPlainText(inner)
      const slugSource = getHeadingSlugSource(inner)
      return processHeading(depth, inner, plainText, slugSource).trimEnd()
    })
    collectAnchorLinks(result)
    return result
  }

  // Syntax highlighting for code blocks (uses shared highlighter)
  renderer.code = ({ text, lang }: Tokens.Code) => {
    const html = highlightCodeSync(shiki, text, lang || 'text')
    // Add copy button
    return `<div class="readme-code-block" >
<button type="button" class="readme-copy-button" aria-label="Copy code" check-icon="i-lucide:check" copy-icon="i-lucide:copy" data-copy>
<span class="i-lucide:copy" aria-hidden="true"></span>
<span class="sr-only">Copy code</span>
</button>
${html}
</div>`
  }

  function collectPlaygroundLink(url: string, label?: string) {
    const provider = matchPlaygroundProvider(url)
    if (!provider || seenUrls.has(url)) return
    seenUrls.add(url)
    collectedLinks.push({
      url,
      provider: provider.id,
      providerName: provider.name,
      label: decodeHtmlEntities(label || provider.name),
    })
  }

  function collectAnchorLinks(html: string, fallback?: string) {
    const anchors = /<a\b[^>]*?\shref=(["'])([^"']*)\1[^>]*>([\s\S]*?)<\/a>/gi
    for (const [, , href, inner] of html.matchAll(anchors)) {
      if (href)
        collectPlaygroundLink(
          decodeHtmlEntities(href),
          stripHtmlTags(inner ?? '').trim() || fallback,
        )
    }
  }

  const renderLink = renderer.link.bind(renderer)
  renderer.link = function (token: Tokens.Link) {
    const { href, title, tokens } = token
    if (!href) return this.parser.parseInline(tokens)
    const link = renderLink(token)
    const alt = tokens.length === 1 && tokens[0]?.type === 'image' ? tokens[0].text : ''
    collectAnchorLinks(link, alt || title || undefined)
    return link
  }

  function resolveImageUrl(url: string) {
    const resolved = resolveUrl(url, 'image', npmPackageName, repoInfo)
    const image = URL.parse(resolved.startsWith('//') ? `https:${resolved}` : resolved)
    if (!image || !isAllowedImageUrl(image.href)) return ''
    if (
      repoInfo &&
      getProviderConfig(repoInfo.provider)?.matchHost(image.hostname) &&
      hasProtocol(url, { acceptRelative: true })
    ) {
      image.pathname = convertBlobOrFileToRawUrl(image.pathname, repoInfo.provider)
    }
    return toProxiedImageUrl(image.href, useRuntimeConfig().imageProxySecret)
  }

  // GitHub-style callouts: > [!NOTE], > [!TIP], etc.
  renderer.blockquote = function ({ tokens }: Tokens.Blockquote) {
    const body = this.parser.parse(tokens)

    const calloutMatch = body.match(/^<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br>)?\s*/i)

    if (calloutMatch?.[1]) {
      const calloutType = calloutMatch[1].toLowerCase()
      const cleanedBody = body.replace(calloutMatch[0], '<p>')
      return `<blockquote data-callout="${calloutType}">${cleanedBody}</blockquote>\n`
    }

    return `<blockquote>${body}</blockquote>\n`
  }

  renderer.tablecell = function ({ tokens, header }: Tokens.TableCell) {
    const text = this.parser.parseInline(tokens)
    const tag = header ? 'th' : 'td'
    const scopeAttr = header ? ' scope="col"' : ''
    return `<${tag}${scopeAttr}>${text}</${tag}>\n`
  }

  const tokens = marked.lexer(markdownBody)
  const languages = new Set<string>()
  marked.walkTokens(tokens, token => {
    if (token.type === 'code' && token.lang) {
      token.lang = /^[\w.+#-]+(?=\s|$)/.exec(token.lang)?.[0] ?? 'text'
      languages.add(token.lang)
    }
  })
  const shiki = await getShikiHighlighter(languages)
  const rawHtml = frontmatterHtml + marked.parser(tokens, { renderer })

  let codeDepth = 0
  const sanitized = sanitizeHtml(rawHtml, {
    onOpenTag(name) {
      if (LITERAL_TAGS.has(name)) codeDepth++
    },
    onCloseTag(name) {
      if (LITERAL_TAGS.has(name)) codeDepth--
    },
    textFilter: text => (codeDepth ? text : convertToEmoji(text)),
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTR,
    allowedSchemes: ['http', 'https', 'mailto'],
    // disallow styles other than the ones shiki emits
    allowedStyles: {
      span: {
        'color': [/^#[0-9a-f]{3,8}$/i],
        '--shiki-light': [/^#[0-9a-f]{3,8}$/i],
      },
    },
    // Transform img src URLs (GitHub blob → raw, relative → GitHub raw)
    transformTags: {
      pre: (tagName, attribs) => ({ tagName, attribs: { ...attribs, tabindex: '0' } }),
      // Headings are already processed to correct semantic levels by processHeading()
      // during the marked rendering pass. The sanitizer just needs to preserve them.
      // For any stray headings that didn't go through processHeading (shouldn't happen),
      // we still apply a safe fallback shift.
      h1: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h1', attribs }
        return { tagName: 'h3', attribs: { ...attribs, 'data-level': '1' } }
      },
      h2: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h2', attribs }
        return { tagName: 'h4', attribs: { ...attribs, 'data-level': '2' } }
      },
      h3: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h3', attribs }
        return { tagName: 'h5', attribs: { ...attribs, 'data-level': '3' } }
      },
      h4: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h4', attribs }
        return { tagName: 'h6', attribs: { ...attribs, 'data-level': '4' } }
      },
      h5: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h5', attribs }
        return { tagName: 'h6', attribs: { ...attribs, 'data-level': '5' } }
      },
      h6: (_, attribs) => {
        if (attribs['data-level']) return { tagName: 'h6', attribs }
        return { tagName: 'h6', attribs: { ...attribs, 'data-level': '6' } }
      },
      img: (tagName, attribs) => {
        const src = resolveImageUrl(attribs.src ?? '')
        if (!src) return { tagName: 'span', attribs: {}, text: attribs.alt }
        return { tagName, attribs: { ...attribs, src } }
      },
      source: (tagName, attribs) => {
        if (attribs.src) attribs.src = resolveImageUrl(attribs.src)
        if (attribs.srcset) {
          const candidates: string[] = []
          for (const [, url, descriptor] of attribs.srcset.matchAll(
            /([^\s,]\S*)(?:(?<!,)\s+([^,]*))?/g,
          )) {
            const src = url && resolveImageUrl(url.replace(/,+$/, ''))
            if (src) candidates.push(descriptor ? `${src} ${descriptor}` : src)
          }
          attribs.srcset = candidates.join(', ')
        }
        return { tagName, attribs }
      },
      a: (tagName, attribs) => {
        if (!attribs.href) return { tagName, attribs }
        const href = resolveUrl(attribs.href, 'link', npmPackageName, repoInfo)
        collectPlaygroundLink(href)
        if (hasProtocol(href, { acceptRelative: true })) {
          attribs.rel = 'nofollow noreferrer noopener'
          attribs.target = '_blank'
        }
        attribs.href = href
        return { tagName, attribs }
      },
      th: (tagName, attribs) => {
        const scope = attribs.scope
        if (scope === 'row' || scope === 'col' || scope === 'rowgroup' || scope === 'colgroup') {
          return { tagName, attribs }
        }
        return { tagName, attribs: { ...attribs, scope: 'col' } }
      },
      div: prefixId,
      p: prefixId,
      span: prefixId,
      section: prefixId,
      article: prefixId,
    },
  })

  return {
    html: removeNestedAnchors(sanitized),
    mdExists: Boolean(content),
    playgroundLinks: collectedLinks,
    toc,
  }
}
