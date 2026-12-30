import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderReadmeHtml } from '#server/utils/readme'
import { stripHtmlTags } from '#shared/utils/html'

beforeEach(() => {
  vi.stubGlobal('useRuntimeConfig', () => ({ imageProxySecret: 'test-secret' }))
})

afterEach(() => vi.unstubAllGlobals())

describe('shared README and changelog Markdown', () => {
  it('keeps mail links and description lists while removing unsafe markup', async () => {
    const { html } = await renderReadmeHtml(
      '[Team](mailto:team@example.org)\n\n<dl onclick="bad()"><dt>API</dt><dd><a href="mailto:api@example.org">Contact</a><script>bad()</script></dd></dl>',
      'demo',
    )
    expect(html).toContain('href="mailto:team@example.org"')
    expect(html).toContain('<dl><dt>API</dt><dd>')
    expect(html).toContain('href="mailto:api@example.org"')
    expect(html).not.toContain('bad()')
  })

  it('expands emoji in prose only and keeps hyphenated fence identifiers', async () => {
    const { html } = await renderReadmeHtml(
      [
        ':rocket: `:rocket:` [link](https://example.org/:rocket:)',
        '',
        '```my-lang',
        ':rocket:',
        '```',
        '',
        '```python',
        'print(":rocket:")',
        '```',
      ].join('\n'),
      'demo',
    )
    expect(html).toContain('🚀 <code>:rocket:</code>')
    expect(html).toContain('href="https://example.org/:rocket:"')
    expect(html).toContain('<code class="language-my-lang">:rocket:</code>')
    expect(stripHtmlTags(html)).toContain('print(":rocket:")')
  })

  it('keeps alt text without loading blocked images or picture sources', async () => {
    const { html } = await renderReadmeHtml(
      '![Offline](http://localhost/logo.png)\n\n<picture><source srcset="http://127.0.0.1/x 2x"><img src="javascript:bad" alt="Badge" onerror="bad()"></picture>',
      'demo',
    )
    expect(html).toContain('Offline')
    expect(html).toContain('Badge')
    expect(html).not.toMatch(/src(?:set)?=|onerror|bad\(/)
  })
})

describe('PyPI release descriptions', () => {
  const releases = [
    {
      version: '1.0',
      source: 'https://github.com/acme/demo/tree/v1.0/packages/core',
      expected: [
        'href="https://github.com/acme/demo/blob/v1.0/packages/core/guide.md"',
        'href="https://github.com/acme/demo/blob/v1.0/API.md#start"',
        'src="https://raw.githubusercontent.com/acme/demo/v1.0/logo.png"',
      ],
      description_content_type: 'text/markdown; charset=UTF-8',
      description: '[Guide](guide.md) [Root](/API.md#start) ![Logo](/logo.png)',
    },
    {
      version: '1.1',
      source: 'https://gitlab.com/acme/group/demo/-/tree/stable',
      description_content_type: 'text/markdown',
      description: '[Guide](guide.md) [Root](/API.md#start) ![Logo](/logo.png)',
      expected: [
        'href="https://gitlab.com/acme/group/demo/-/blob/stable/guide.md"',
        'src="https://gitlab.com/acme/group/demo/-/raw/stable/logo.png"',
      ],
    },
    {
      version: '2.0',
      expected: [
        '<pre>Title\n=====\n\n.. raw:: html\n\n   &lt;script&gt;bad()&lt;/script&gt;</pre>',
      ],
      description_content_type: 'text/x-rst',
      description: 'Title\n=====\n\n.. raw:: html\n\n   <script>bad()</script>',
    },
    {
      version: '3.0',
      description_content_type: 'text/plain',
      description: '**plain** <b>text</b>',
      expected: ['<pre>**plain** &lt;b&gt;text&lt;/b&gt;</pre>'],
    },
  ]

  beforeEach(() => {
    vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
    vi.stubGlobal('defineEventHandler', defineEventHandler)
    vi.stubGlobal('getRouterParam', getRouterParam)
    vi.stubGlobal('getQuery', getQuery)
    vi.stubGlobal('renderReadmeHtml', renderReadmeHtml)
    vi.stubGlobal('useStorage', () => ({ getItem: async () => null, setItem: async () => {} }))
    vi.stubGlobal('fetch', async (url: string) => {
      const version = new URL(url).pathname.split('/').at(-2)
      const release = releases.find(item => item.version === version)
      if (!release) return new Response(null, { status: 404 })
      return Response.json({
        info: {
          name: 'demo',
          version,
          description: release.description,
          description_content_type: release.description_content_type,
          project_urls: { Source: release.source },
        },
        urls: [],
      })
    })
  })

  it.each(releases)('uses version $version in both views', async release => {
    const { version } = release
    const { default: raw } = await import('#server/api/pypi/readme/markdown/[name].get')
    const { default: rendered } = await import('#server/api/pypi/readme/[name].get')
    const req = new IncomingMessage(new Socket())
    req.url = `/demo?version=${version}`
    const event = createEvent(req, new ServerResponse(req))
    event.context.params = { name: 'demo' }
    expect(await raw(event)).toMatchObject({
      version,
      contentType: release.description_content_type,
      markdown: release.description,
    })
    const result = await rendered(event)
    expect(result.contentType).toBe(release.description_content_type)
    for (const fragment of release.expected) expect(result.html).toContain(fragment)
  })
})
