import { readFileSync } from 'node:fs'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { gzipSync } from 'node:zlib'
import { createEvent, getRequestURL, getRouterParam } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { highlightCode } from '#server/utils/code-highlight'
import { renderReadmeHtml } from '#server/utils/readme'
import { getRequestAbortSignal } from '#server/utils/request-abort'
import { getLanguageFromPath } from '#shared/utils/code-language'
import { CACHE_MAX_AGE_ONE_YEAR } from '#shared/utils/constants'
import {
  buildPypiFileTree,
  extractPypiArchiveEntries,
  openPypiArchives,
  pickPypiInspectableFile,
  readPypiFile,
} from '#shared/pypi/archive'
import type { PypiProjectFile } from '#server/utils/pypi-package'

const limits = { archive: 1024 * 1024, tar: 1024 * 1024, entries: 100 }

function tarHeader(name: string, size: number, type = '0'): Buffer {
  const header = Buffer.alloc(512)
  header.write(name, 0, 100, 'utf8')
  header.write('0000644\0', 100, 8, 'ascii')
  header.write('0000000\0', 108, 8, 'ascii')
  header.write('0000000\0', 116, 8, 'ascii')
  header.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii')
  header.write('00000000000\0', 136, 12, 'ascii')
  header.fill(' ', 148, 156)
  header.write(type, 156, 1, 'ascii')
  header.write('ustar\0', 257, 6, 'ascii')

  let sum = 0
  for (const byte of header) sum += byte
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii')
  return header
}

function tarFile(name: string, content: string): Buffer {
  const body = Buffer.from(content)
  const padding = Buffer.alloc((512 - (body.length % 512)) % 512)
  return Buffer.concat([tarHeader(name, body.length), body, padding])
}

function makeTarGz(files: Record<string, string>): Buffer {
  return gzipSync(
    Buffer.concat([
      ...Object.entries(files).map(([name, content]) => tarFile(name, content)),
      Buffer.alloc(1024),
    ]),
  )
}

describe('pypi-files utils', () => {
  it('prefers source distributions before wheels for source browsing', () => {
    const files: PypiProjectFile[] = [
      {
        filename: 'demo-1.0.0-py3-none-any.whl',
        packagetype: 'bdist_wheel',
        url: 'https://example.test/wheel',
      },
      { filename: 'demo-1.0.0.tar.gz', packagetype: 'sdist', url: 'https://example.test/sdist' },
    ]

    expect(pickPypiInspectableFile(files)?.filename).toBe('demo-1.0.0.tar.gz')
  })

  it('honors explicit wheel and source distribution preferences', () => {
    const files: PypiProjectFile[] = [
      {
        filename: 'demo-1.0.0-py3-none-any.whl',
        packagetype: 'bdist_wheel',
        url: 'https://example.test/wheel',
      },
      { filename: 'demo-1.0.0.tar.gz', packagetype: 'sdist', url: 'https://example.test/sdist' },
    ]

    expect(pickPypiInspectableFile(files, 'wheels')?.filename).toBe('demo-1.0.0-py3-none-any.whl')
    expect(pickPypiInspectableFile(files, 'sdist')?.filename).toBe('demo-1.0.0.tar.gz')
  })

  it('strips the archive root and builds a nested file tree', () => {
    const entries = [
      { path: 'demo-1.0.0/src/demo/__init__.py', size: 12 },
      { path: 'demo-1.0.0/README.md', size: 20 },
    ]

    expect(buildPypiFileTree(entries)).toEqual([
      {
        name: 'src',
        path: 'src',
        type: 'directory',
        size: 12,
        children: [
          {
            name: 'demo',
            path: 'src/demo',
            type: 'directory',
            size: 12,
            children: [
              { name: '__init__.py', path: 'src/demo/__init__.py', type: 'file', size: 12 },
            ],
          },
        ],
      },
      { name: 'README.md', path: 'README.md', type: 'file', size: 20 },
    ])
  })

  it('lists a wheel and reads one file even if a sibling uses unsupported compression', async () => {
    const archive = readFileSync(
      new URL('../../../fixtures/pypi/unsupported-sibling.zip', import.meta.url),
    )
    const entries = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(archive)),
      'demo.whl',
      limits,
    )
    expect(buildPypiFileTree(entries).map(file => file.name)).toEqual(['demo.py', 'other.py'])
    expect(new TextDecoder().decode(await readPypiFile(entries, 'demo.py'))).toBe(
      'print(1)\n'.repeat(100),
    )
  })

  it('extracts text files from a PyPI sdist tarball', async () => {
    const archive = makeTarGz({
      'demo-1.0.0/README.md': '# demo\n',
      'demo-1.0.0/src/demo/__init__.py': 'name = "demo"\n',
    })

    const entries = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(archive)),
      'demo-1.0.0.tar.gz',
      limits,
    )

    expect(entries.map(entry => entry.path)).toEqual([
      'demo-1.0.0/README.md',
      'demo-1.0.0/src/demo/__init__.py',
    ])
    expect(new TextDecoder().decode(await readPypiFile(entries, 'src/demo/__init__.py'))).toBe(
      'name = "demo"\n',
    )
  })

  it('limits the files in a tarball, not its directories and metadata records', async () => {
    const record = tarFile('PaxHeader', '19 mtime=1700000.5\n')
    record.write('x', 156, 1, 'ascii')
    const archive = gzipSync(
      Buffer.concat([
        ...Array.from({ length: 3 }, (_, index) => tarHeader(`demo/dir${index}/`, 0, '5')),
        record,
        tarFile('demo/a.py', 'a'),
        record,
        tarFile('demo/b.py', 'b'),
        Buffer.alloc(1024),
      ]),
    )
    const open = (entries: number) =>
      extractPypiArchiveEntries(new Response(Uint8Array.from(archive)), 'demo.tar.gz', {
        ...limits,
        entries,
      })

    expect((await open(2)).map(entry => entry.path)).toEqual(['demo/a.py', 'demo/b.py'])
    await expect(open(1)).rejects.toMatchObject({ statusCode: 413 })
  })

  it('reads the full path of a file whose name does not fit the tar header', async () => {
    const path = `demo/${'nested/'.repeat(20)}module.py`
    const content = ` path=${path}\n`
    const length = content.length + String(content.length + 3).length
    const record = tarFile('PaxHeader', `${length}${content}`)
    record.write('x', 156, 1, 'ascii')
    const archive = gzipSync(
      Buffer.concat([record, tarFile(path.slice(0, 100), 'x = 1\n'), Buffer.alloc(1024)]),
    )
    const [entry] = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(archive)),
      'demo.tar.gz',
      limits,
    )

    expect(entry?.path).toBe(path)
  })

  it.each([
    ['bytes after the last record', '19 mtime=1700000.5\n\0'],
    ['a record longer than the header', '99 path=a\n'],
    ['a record without a length', ' path=a\n'],
  ])('rejects an extended header with %s', async (_, content) => {
    const record = tarFile('PaxHeader', content)
    record.write('x', 156, 1, 'ascii')
    const archive = gzipSync(Buffer.concat([record, tarFile('demo/a.py', 'a'), Buffer.alloc(1024)]))

    await expect(
      extractPypiArchiveEntries(new Response(Uint8Array.from(archive)), 'demo.tar.gz', limits),
    ).rejects.toMatchObject({ statusCode: 422 })
  })

  it('gives the same checksum to the same file in a tarball and in a zip', async () => {
    const zip = readFileSync(
      new URL('../../../fixtures/pypi/unsupported-sibling.zip', import.meta.url),
    )
    const [zipped] = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(zip)),
      'demo.whl',
      limits,
    )
    const [packed] = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(makeTarGz({ 'demo.py': 'print(1)\n'.repeat(100) }))),
      'demo.tar.gz',
      limits,
    )

    expect(zipped?.path).toBe('demo.py')
    expect(packed?.crc32()).toBe(zipped?.crc32())
  })

  it('cancels an oversized download even without a Content-Length header', async () => {
    let cancelled = false
    const response = new Response(
      new ReadableStream({
        pull(controller) {
          controller.enqueue(new Uint8Array(5))
        },
        cancel() {
          cancelled = true
        },
      }),
    )
    await expect(
      extractPypiArchiveEntries(response, 'demo.whl', { ...limits, archive: 9 }),
    ).rejects.toMatchObject({ statusCode: 413 })
    expect(cancelled).toBe(true)
  })

  it('rejects a small gzip stream expanding beyond the TAR limit', async () => {
    const archive = makeTarGz({ 'demo/README': 'x'.repeat(10000) })
    await expect(
      extractPypiArchiveEntries(new Response(Uint8Array.from(archive)), 'demo.tar.gz', {
        ...limits,
        tar: 4096,
      }),
    ).rejects.toMatchObject({ statusCode: 413 })
  })

  it('keeps a single root-level file accessible and enforces the 500 KiB file limit', async () => {
    const archive = makeTarGz({ 'demo.py': 'x'.repeat(500 * 1024 + 1) })
    const entries = await extractPypiArchiveEntries(
      new Response(Uint8Array.from(archive)),
      'demo.tar.gz',
      limits,
    )
    expect(buildPypiFileTree(entries)[0]?.path).toBe('demo.py')
    await expect(readPypiFile(entries, 'demo.py')).rejects.toMatchObject({ statusCode: 413 })
  })

  it('does not select a yanked distribution for browsing', () => {
    const file = { filename: 'demo.zip', url: 'https://example.test/demo.zip', yanked: true }
    expect(pickPypiInspectableFile([file])).toBeUndefined()
  })
})

describe('openPypiArchives', () => {
  const wheel = readFileSync(
    new URL('../../../fixtures/pypi/unsupported-sibling.zip', import.meta.url),
  )
  const distribution = (packagetype: 'sdist' | 'bdist_wheel', size: number) => {
    const filename = packagetype === 'sdist' ? 'demo-1.tar.gz' : 'demo-1.whl'
    return { packagetype, filename, size, url: `https://files.pythonhosted.org/${filename}` }
  }
  const small = [distribution('sdist', 10), distribution('bdist_wheel', 10)]
  const large = [distribution('sdist', limits.archive + 1), distribution('bdist_wheel', 10)]

  function serve(status = 200) {
    vi.stubGlobal('fetch', async (url: string) =>
      status === 200
        ? new Response(
            Uint8Array.from(url.endsWith('.whl') ? wheel : makeTarGz({ 'demo-1/source.py': 'x' })),
          )
        : new Response(null, { status }),
    )
  }
  const paths = ({ archives }: Awaited<ReturnType<typeof openPypiArchives>>) =>
    archives.map(entries => entries.map(entry => entry.path))

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the wheel when the source distribution exceeds the limits', async () => {
    serve()
    expect(paths(await openPypiArchives([large], 'all', limits))).toEqual([['demo.py', 'other.py']])
  })

  it('opens the same kind of distribution for both releases', async () => {
    serve()
    expect(paths(await openPypiArchives([small, large], 'all', limits))).toEqual([
      ['demo.py', 'other.py'],
      ['demo.py', 'other.py'],
    ])
  })

  it('skips an oversized wheel when the release has a smaller one', async () => {
    serve()
    const wheels = [
      distribution('bdist_wheel', limits.archive + 1),
      distribution('bdist_wheel', 10),
    ]
    expect(paths(await openPypiArchives([wheels], 'all', limits))).toEqual([
      ['demo.py', 'other.py'],
    ])
  })

  it('reopens a legacy build that was compared because one release has nothing else', async () => {
    vi.stubGlobal(
      'fetch',
      async (url: string) =>
        new Response(
          Uint8Array.from(url.endsWith('.zip') ? wheel : makeTarGz({ 'demo-1/source.py': 'x' })),
        ),
    )
    const legacy = {
      packagetype: 'bdist_dumb',
      filename: 'demo-1.linux-x86_64.zip',
      size: 10,
      url: 'https://files.pythonhosted.org/demo-1.linux-x86_64.zip',
    }
    const newer = [...small, legacy]
    const compared = await openPypiArchives([[legacy], newer], 'all', limits)
    const reopened = await openPypiArchives([newer], compared.distribution, limits)

    expect(paths(reopened)).toEqual([['demo.py', 'other.py']])
    expect(pickPypiInspectableFile(newer, compared.distribution)).toBe(legacy)
  })

  it('fails with 413 when no distribution fits', async () => {
    serve()
    await expect(
      openPypiArchives([[distribution('sdist', limits.archive + 1)]], 'all', limits),
    ).rejects.toMatchObject({ statusCode: 413 })
  })

  it('reports a failed download instead of silently opening another distribution', async () => {
    serve(500)
    await expect(openPypiArchives([small], 'all', limits)).rejects.toMatchObject({
      statusCode: 502,
    })
  })
})

function newEvent() {
  const request = new IncomingMessage(new Socket())
  return createEvent(request, new ServerResponse(request))
}

it('downloads a distribution once for the tree and two source files', async ({
  onTestFinished,
}) => {
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const files = { 'a.py': 'x = 1\n', 'b.py': 'y = 2\n' }
  const archive = makeTarGz(files)
  const download = vi.fn(() => new Response(Uint8Array.from(archive)))
  vi.stubGlobal('fetch', download)
  vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
  vi.stubGlobal('CACHE_MAX_AGE_ONE_YEAR', CACHE_MAX_AGE_ONE_YEAR)
  vi.stubGlobal('getLanguageFromPath', getLanguageFromPath)
  vi.stubGlobal('highlightCode', highlightCode)
  const { getPypiPackageFileTree, getPypiPackageFileContent } =
    await import('#server/utils/pypi-files')
  const distribution = {
    name: 'demo',
    version: '1',
    repoInfo: undefined,
    digest: 'original',
    file: {
      url: 'https://files.pythonhosted.org/demo.tar.gz',
      filename: 'demo.tar.gz',
      size: archive.length,
    },
    signal: new AbortController().signal,
  }
  const { tree } = await getPypiPackageFileTree(newEvent(), distribution)
  expect(tree.map(node => node.path)).toEqual(Object.keys(files))
  for (const [path, content] of Object.entries(files)) {
    expect(
      (
        await getPypiPackageFileContent(
          newEvent(),
          { ...distribution, signal: new AbortController().signal },
          path,
        )
      ).content,
    ).toBe(content)
  }
  expect(download).toHaveBeenCalledTimes(1)

  const updated = makeTarGz({ ...files, 'a.py': 'x = 3\n' })
  download.mockReturnValueOnce(new Response(Uint8Array.from(updated)))
  const result = await getPypiPackageFileContent(
    newEvent(),
    { ...distribution, digest: 'updated' },
    'a.py',
  )
  expect(result.content).toBe('x = 3\n')
})

it('resolves archive Markdown relative to the file inside the release directory', async ({
  onTestFinished,
}) => {
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const archive = makeTarGz({ 'demo-1/docs/index.md': '[Help](help.md) [Root](/README.md)' })
  vi.stubGlobal('fetch', () => new Response(Uint8Array.from(archive)))
  vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
  vi.stubGlobal('CACHE_MAX_AGE_ONE_YEAR', CACHE_MAX_AGE_ONE_YEAR)
  vi.stubGlobal('getLanguageFromPath', getLanguageFromPath)
  vi.stubGlobal('highlightCode', highlightCode)
  vi.stubGlobal('renderReadmeHtml', renderReadmeHtml)
  vi.stubGlobal('getRequestURL', getRequestURL)
  vi.stubGlobal('getRouterParam', getRouterParam)
  vi.stubGlobal('getRequestAbortSignal', getRequestAbortSignal)
  vi.stubGlobal('fetchPypiProject', async () => ({
    info: {
      name: 'demo',
      version: '1',
      project_urls: { Code: 'https://gitlab.com/team/sub/demo/-/tree/release/python' },
    },
    urls: [
      {
        url: 'https://files.pythonhosted.org/demo-1.tar.gz',
        filename: 'demo-1.tar.gz',
        packagetype: 'sdist',
        digests: { sha256: 'markdown' },
        size: archive.length,
      },
    ],
  }))
  const { getPypiPackageFileContent, resolvePypiArchive } = await import('#server/utils/pypi-files')
  const event = newEvent()
  event.context.params = { name: 'demo', version: '1' }
  const result = await getPypiPackageFileContent(
    event,
    await resolvePypiArchive(event),
    'docs/index.md',
  )
  expect(result.markdownHtml?.html).toContain(
    'href="https://gitlab.com/team/sub/demo/-/blob/release/python/docs/help.md"',
  )
  expect(result.markdownHtml?.html).toContain(
    'href="https://gitlab.com/team/sub/demo/-/blob/release/README.md"',
  )
})
