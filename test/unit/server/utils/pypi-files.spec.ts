import { readFileSync } from 'node:fs'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { gzipSync } from 'node:zlib'
import { createEvent } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { highlightCode } from '#server/utils/code-highlight'
import { getLanguageFromPath } from '#shared/utils/code-language'
import { CACHE_MAX_AGE_ONE_YEAR } from '#shared/utils/constants'
import {
  buildPypiFileTree,
  extractPypiArchiveEntries,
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
