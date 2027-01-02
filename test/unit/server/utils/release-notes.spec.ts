import type { H3Event } from 'h3'
import type { ReleaseNotes } from '#shared/types/release-notes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const event = {} as H3Event
const upstream = vi.fn<typeof fetch>()
const responses = new Map<string, () => Response>()

function project(name: string, version: string, source?: string) {
  const info = { name, version, project_urls: source ? { Source: source } : {} }
  const body = { info, urls: [{}], releases: { [version]: [{}] } }
  responses.set(`https://pypi.org/pypi/${name}/${version}/json`, () => Response.json(body))
  responses.set(`https://pypi.org/pypi/${name}/json`, () => Response.json(body))
}

const forgeRequests = () =>
  upstream.mock.calls.map(([url]) => String(url)).filter(url => !url.startsWith('https://pypi.org'))

let fetchReleaseNotes: (event: H3Event, name: string, version: string) => Promise<ReleaseNotes>

beforeEach(async () => {
  vi.resetModules()
  responses.clear()
  upstream
    .mockReset()
    .mockImplementation(
      async url => responses.get(String(url))?.() ?? new Response(null, { status: 404 }),
    )
  vi.stubGlobal('fetch', upstream)
  vi.stubGlobal('defineCachedFunction', (fn: Function) => fn)
  vi.stubGlobal('useRuntimeConfig', () => ({ imageProxySecret: 'test-secret' }))
  vi.stubGlobal('useStorage', () => ({
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  }))
  ;({ fetchReleaseNotes } = await import('#server/utils/release-notes'))
})

afterEach(() => vi.unstubAllGlobals())

describe('fetchReleaseNotes', () => {
  it('renders safe GitHub notes with links pinned to the release tag', async () => {
    project('demo', '1.2.0', 'https://github.com/acme/demo')
    responses.set('https://ungh.cc/repos/acme/demo/releases', () =>
      Response.json({
        releases: [
          { tag: 'v2.0.0', markdown: 'Latest notes' },
          {
            tag: 'v1.2.0',
            markdown: '# Fixes\n[Guide](docs/guide.md) [Top](#fixes) <script>bad()</script>',
          },
        ],
      }),
    )
    const notes = await fetchReleaseNotes(event, 'demo', '1.2.0')
    expect(notes).toMatchObject({
      status: 'matched',
      provider: 'github',
      tag: 'v1.2.0',
      url: 'https://github.com/acme/demo/releases/tag/v1.2.0',
      markdown: expect.stringContaining('# Fixes'),
    })
    const html = notes.status === 'matched' ? notes.html : ''
    expect(html).toContain('href="https://github.com/acme/demo/blob/v1.2.0/docs/guide.md"')
    expect(html).toContain('id="release-notes-fixes"')
    expect(html).toContain('href="#release-notes-fixes"')
    expect(html).not.toContain('bad()')
  })

  it.each([
    [
      'GitLab',
      'https://gitlab.gnome.org/GNOME/sub/demo.git',
      'https://gitlab.gnome.org/api/v4/projects/GNOME%2Fsub%2Fdemo/releases?per_page=50',
      { tag_name: '1.0', description: 'See [docs](docs/a.md)' },
      'https://gitlab.gnome.org/GNOME/sub/demo/-/releases/1.0',
      'https://gitlab.gnome.org/GNOME/sub/demo/-/blob/1.0/docs/a.md',
    ],
    [
      'Codeberg',
      'https://codeberg.org/acme/demo',
      'https://codeberg.org/api/v1/repos/acme/demo/releases?limit=50',
      { tag_name: '1.0', body: 'See [docs](docs/a.md)' },
      'https://codeberg.org/acme/demo/releases/tag/1.0',
      'https://codeberg.org/acme/demo/src/tag/1.0/docs/a.md',
    ],
  ])('loads notes from %s', async (_, source, listUrl, release, url, link) => {
    project('demo', '1.0', source)
    responses.set(listUrl, () => Response.json([release]))
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toMatchObject({
      status: 'matched',
      url,
      html: expect.stringContaining(`href="${link}"`),
    })
  })

  it('requests the exact tag when the release is older than the listed ones', async () => {
    project('demo', '1.0', 'https://github.com/acme/demo')
    responses.set('https://ungh.cc/repos/acme/demo/releases', () =>
      Response.json({ releases: [{ tag: 'v9.0', markdown: 'Latest notes' }] }),
    )
    responses.set('https://api.github.com/repos/acme/demo/releases/tags/v1.0', () =>
      Response.json({ tag_name: 'v1.0', body: 'First release' }),
    )
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toMatchObject({
      status: 'matched',
      tag: 'v1.0',
      markdown: 'First release',
    })
  })

  it('reports an unmatched version without returning the latest notes', async () => {
    project('demo', '1.0', 'https://github.com/acme/demo')
    responses.set('https://ungh.cc/repos/acme/demo/releases', () =>
      Response.json({
        releases: [
          { tag: 'v1.0', draft: true },
          { tag: 'v3.0rc1', prerelease: true },
          { tag: 'v2.0', markdown: 'Latest notes' },
        ],
      }),
    )
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toEqual({
      status: 'unmatched',
      provider: 'github',
      latest: { tag: 'v2.0', url: 'https://github.com/acme/demo/releases/tag/v2.0' },
    })
  })

  it('treats a repository without releases as unmatched', async () => {
    project('demo', '1.0', 'https://github.com/acme/demo')
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toMatchObject({
      status: 'unmatched',
      latest: null,
    })
    expect(forgeRequests()).toHaveLength(1)
  })

  it('fails on a rate limit instead of reporting no match, and waits before retrying', async () => {
    project('demo', '1.0', 'https://github.com/acme/demo')
    responses.set('https://ungh.cc/repos/acme/demo/releases', () =>
      Response.json({ releases: [{ tag: 'v2.0' }] }),
    )
    responses.set(
      'https://api.github.com/repos/acme/demo/releases/tags/v1.0',
      () => new Response(null, { status: 403, headers: { 'X-RateLimit-Remaining': '0' } }),
    )
    await expect(fetchReleaseNotes(event, 'demo', '1.0')).rejects.toMatchObject({ statusCode: 503 })
    await expect(fetchReleaseNotes(event, 'demo', '1.0')).rejects.toMatchObject({ statusCode: 503 })
    expect(forgeRequests().filter(url => url.startsWith('https://api.github.com'))).toHaveLength(1)
  })

  it.each([
    ['an outage', () => new Response(null, { status: 502 })],
    ['a malformed response', () => Response.json({ error: 'nope' })],
  ])('fails on %s', async (_, response) => {
    project('demo', '1.0', 'https://codeberg.org/acme/demo')
    responses.set('https://codeberg.org/api/v1/repos/acme/demo/releases?limit=50', response)
    await expect(fetchReleaseNotes(event, 'demo', '1.0')).rejects.toMatchObject({ statusCode: 503 })
  })

  it.each([
    'https://git.internal.example/acme/demo',
    'https://bitbucket.org/acme/demo',
    'https://gitlab.com.example.org/acme/demo',
    'https://github.com/acme/demo%3Fx',
    undefined,
  ])('sends no request for the unsupported source %s', async source => {
    project('demo', '1.0', source)
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toEqual({ status: 'unsupported' })
    expect(forgeRequests()).toEqual([])
  })

  it('ignores the homepage repository when the project declares another source', async () => {
    const info = {
      name: 'demo',
      version: '1.0',
      project_urls: {
        Source: 'https://hg.example.org/demo',
        Homepage: 'https://github.com/acme/site',
      },
    }
    responses.set('https://pypi.org/pypi/demo/1.0/json', () => Response.json({ info, urls: [{}] }))
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toEqual({ status: 'unsupported' })
    expect(forgeRequests()).toEqual([])
  })

  it('uses the current repository when an old release declares none', async () => {
    project('demo', '1.0')
    const info = {
      name: 'demo',
      version: '2.0',
      project_urls: { Source: 'https://codeberg.org/acme/demo' },
    }
    responses.set('https://pypi.org/pypi/demo/json', () =>
      Response.json({ info, urls: [{}], releases: { '2.0': [{}] } }),
    )
    responses.set('https://codeberg.org/api/v1/repos/acme/demo/releases?limit=50', () =>
      Response.json([{ tag_name: '1.0', body: 'Old notes' }]),
    )
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toMatchObject({ markdown: 'Old notes' })
  })

  it('follows a renamed repository on the same host only', async () => {
    const listUrl = 'https://codeberg.org/api/v1/repos/acme/demo/releases?limit=50'
    const redirect = (location: string) => () =>
      new Response(null, { status: 301, headers: { location } })
    project('demo', '1.0', 'https://codeberg.org/acme/demo')
    responses.set('https://codeberg.org/api/v1/repos/new/demo/releases', () =>
      Response.json([{ tag_name: '1.0', body: 'Moved' }]),
    )
    responses.set(listUrl, redirect('/api/v1/repos/new/demo/releases'))
    expect(await fetchReleaseNotes(event, 'demo', '1.0')).toMatchObject({ markdown: 'Moved' })

    responses.set(listUrl, redirect('http://169.254.169.254/latest'))
    await expect(fetchReleaseNotes(event, 'demo', '1.0')).rejects.toMatchObject({ statusCode: 503 })
    expect(forgeRequests()).not.toContain('http://169.254.169.254/latest')
  })
})
