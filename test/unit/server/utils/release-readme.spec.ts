import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent, defineEventHandler } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderReadmeHtml } from '#server/utils/readme'
import { parseRepositoryInfo } from '#shared/utils/git-providers'
import { stripHtmlTags } from '#shared/utils/html'

beforeEach(() => {
  vi.stubGlobal('useRuntimeConfig', () => ({ imageProxySecret: 'test-secret' }))
})

afterEach(() => vi.unstubAllGlobals())

describe('shared README and changelog Markdown', () => {
  it('preserves blank lines and spaces inside fences with a shorter nested fence', async () => {
    const { html } = await renderReadmeHtml('~~~~\r\n\r\n~~~  \r\n\r\ncode\r\n~~~~\t\r\n\r\nAfter')
    expect(html).toContain('<code class="language-text">\n~~~  \n\ncode</code>')
    expect(html).toContain('<p>After</p>')
  })

  it('lists each playground once when Markdown encodes its URL', async () => {
    const { playgroundLinks } = await renderReadmeHtml(
      '[Demo](https://stackblitz.com/edit/x?file=src/[id].vue)',
    )
    expect(playgroundLinks).toMatchObject([
      { label: 'Demo', url: 'https://stackblitz.com/edit/x?file=src/%5Bid%5D.vue' },
    ])
  })

  it('preserves query parameters and paths on unrelated image hosts', async () => {
    const { html } = await renderReadmeHtml(
      '[Guide](guide.md?a=1&amp;b=2) ![Badge](https://example.org/tree/badge.png) ![Tree](https://github.com/acme/demo/blob/main/tree/x.png)',
      undefined,
      parseRepositoryInfo('https://github.com/acme/demo'),
    )
    expect(html).toContain('href="https://github.com/acme/demo/blob/HEAD/guide.md?a=1&amp;b=2"')
    expect(html).toContain('url=https%3A%2F%2Fexample.org%2Ftree%2Fbadge.png')
    expect(html).toContain('url=https%3A%2F%2Fgithub.com%2Facme%2Fdemo%2Fraw%2Fmain%2Ftree%2Fx.png')
  })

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
        '```my-lang title="Example"',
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

  it('escapes blocked alt text and keeps only usable picture candidates', async () => {
    const { html } = await renderReadmeHtml(
      '<picture><source src="http://localhost/a" srcset="data:image/png;base64,AAAA 1x, //example.org/b.png 2x"><img src="data:image/png,abc" alt="&lt;img src=x&gt; &amp; text"></picture>',
      'demo',
    )
    expect(html).toContain('&lt;img src=x&gt; &amp; text')
    expect(html).toMatch(
      /srcset="\/api\/registry\/image-proxy\?url=https%3A%2F%2Fexample.org%2Fb.png&amp;sig=[a-f0-9]+ 2x"/,
    )
    expect(html).not.toMatch(/<img|localhost|AAAA/)
  })
})

function readmeEvent(version: string) {
  const req = new IncomingMessage(new Socket())
  req.url = `/demo?version=${version}`
  const event = createEvent(req, new ServerResponse(req))
  event.context.params = { name: 'demo' }
  return event
}

describe('PyPI release descriptions', () => {
  const releases = [
    {
      version: '1.0',
      source: 'https://github.com/acme/demo/tree/v1.0/packages/core',
      blobBaseUrl: 'https://github.com/acme/demo/blob/v1.0',
      expected: [
        'href="https://github.com/acme/demo/blob/v1.0/packages/core/guide.md"',
        'href="https://github.com/acme/demo/blob/v1.0/API.md#start"',
        'href="https://github.com/acme/demo/tree/v1.0/examples/"',
        'src="https://raw.githubusercontent.com/acme/demo/v1.0/logo.png"',
        'src="https://raw.githubusercontent.com/acme/demo/v1.0/packages/core/tree/leaf.png"',
      ],
      description_content_type: 'text/markdown; charset=UTF-8',
      description:
        '[Guide](guide.md) [Root](/API.md#start) [Examples](/examples/) ![Logo](/logo.png) ![Leaf](tree/leaf.png)',
    },
    {
      version: '1.2',
      source: 'git+https://github.com/other/demo.git',
      blobBaseUrl: 'https://github.com/other/demo/blob/HEAD',
      description_content_type: 'text/markdown',
      description:
        '[Guide](../guide.md) [NPM](https://npmjs.com/package/demo) [unsafe](javascript:bad)',
      expected: ['href="https://github.com/other/demo/blob/HEAD/guide.md"', 'href="/package/demo"'],
    },
    {
      version: '1.3',
      source: 'javascript:bad',
      homepage: 'https://demo.example.org/docs/',
      description_content_type: 'text/markdown',
      description: '[File](license.txt) ![Missing](img.png)',
      expected: ['href="license.txt"', '<span>Missing</span>'],
    },
    {
      version: '1.1',
      source: 'https://gitlab.com/acme/group/demo/-/tree/stable',
      blobBaseUrl: 'https://gitlab.com/acme/group/demo/-/blob/stable',
      description_content_type: 'text/markdown',
      description: '[Guide](guide.md) [Examples](examples/) ![Logo](/logo.png)',
      expected: [
        'href="https://gitlab.com/acme/group/demo/-/blob/stable/guide.md"',
        'href="https://gitlab.com/acme/group/demo/-/tree/stable/examples/"',
        'src="https://gitlab.com/acme/group/demo/-/raw/stable/logo.png"',
      ],
    },
    {
      version: '1.4',
      projectHomepage: 'https://example.org/',
      homepage: 'https://github.com/acme/demo/tree/v1/python',
      blobBaseUrl: 'https://github.com/acme/demo/blob/v1',
      description_content_type: 'text/markdown',
      description: '[Guide](guide.md) ![Logo](logo.png)',
      expected: [
        'href="https://github.com/acme/demo/blob/v1/python/guide.md"',
        'src="https://raw.githubusercontent.com/acme/demo/v1/python/logo.png"',
      ],
    },
    {
      version: '1.5',
      source: 'https://codeberg.org/acme/demo/src/tag/v1/python/',
      blobBaseUrl: 'https://codeberg.org/acme/demo/src/tag/v1',
      description_content_type: 'text/markdown',
      description: '[Guide](guide.md) ![Logo](logo.png)',
      expected: [
        'href="https://codeberg.org/acme/demo/src/tag/v1/python/guide.md"',
        'url=https%3A%2F%2Fcodeberg.org%2Facme%2Fdemo%2Fraw%2Ftag%2Fv1%2Fpython%2Flogo.png',
      ],
    },
    {
      version: '1.6',
      repository: 'https://example.org/repositories/demo',
      source: 'https://bitbucket.org/acme/demo/src/v1/python/',
      homepage: 'https://github.com/acme/old',
      blobBaseUrl: 'https://bitbucket.org/acme/demo/src/v1',
      description_content_type: 'text/markdown',
      description: '[Guide](guide.md) [Examples](/examples/)',
      expected: [
        'href="https://bitbucket.org/acme/demo/src/v1/python/guide.md"',
        'href="https://bitbucket.org/acme/demo/src/v1/examples/"',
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
    vi.stubGlobal(
      'defineCachedFunction',
      (
        render: (...args: unknown[]) => unknown,
        options: { getKey: (...args: unknown[]) => string },
      ) => {
        const cache = new Map<string, unknown>()
        return (...args: unknown[]) => {
          const key = options.getKey(...args)
          if (!cache.has(key)) cache.set(key, render(...args))
          return cache.get(key)
        }
      },
    )
    vi.stubGlobal('defineEventHandler', defineEventHandler)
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
          project_urls: {
            Repository: release.repository,
            Source: release.source,
            Homepage: release.projectHomepage,
          },
          home_page: release.homepage,
        },
        urls: [],
      })
    })
  })

  it.each(releases)('uses version $version in both views', async release => {
    const { version } = release
    const { default: raw } = await import('#server/api/pypi/readme/markdown/[name].get')
    const { default: rendered } = await import('#server/api/pypi/readme/[name].get')
    const event = readmeEvent(version)
    const source = await raw(event)
    expect(source).toMatchObject({
      version,
      contentType: release.description_content_type,
      markdown: release.description,
    })
    const result = await rendered(event)
    expect(result.contentType).toBe(release.description_content_type)
    expect(result.html).not.toMatch(/cdn\.jsdelivr\.net\/npm|javascript:/)
    expect(source.repoInfo?.blobBaseUrl).toBe(release.blobBaseUrl)
    for (const fragment of release.expected) expect(result.html).toContain(fragment)
  })

  it.each(['Source-Code', 'GitHub', 'Homepage', 'Project'])(
    'recognizes the PyPI %s source label',
    async label => {
      vi.stubGlobal('fetch', async () =>
        Response.json({
          info: {
            name: 'demo',
            version: '1.0',
            project_urls: { [label]: 'https://github.com/acme/project' },
          },
          urls: [],
        }),
      )
      const { default: raw } = await import('#server/api/pypi/readme/markdown/[name].get')
      const source = await raw(readmeEvent('1.0'))
      expect(source.repoInfo?.blobBaseUrl).toBe('https://github.com/acme/project/blob/HEAD')
    },
  )

  it('refreshes cached links when only the repository revision changes', async () => {
    const { default: rendered } = await import('#server/api/pypi/readme/[name].get')
    for (const revision of ['before', 'after']) {
      vi.stubGlobal('fetch', async () =>
        Response.json({
          info: {
            name: 'demo',
            version: '4.0',
            description_content_type: 'text/markdown',
            description: '[Guide](guide.md)',
            project_urls: { 'Source Code': `https://github.com/owner/demo/tree/${revision}` },
          },
          urls: [],
        }),
      )
      const result = await rendered(readmeEvent('4.0'))
      expect(result.html).toContain(
        `href="https://github.com/owner/demo/blob/${revision}/guide.md"`,
      )
    }
  })
})
