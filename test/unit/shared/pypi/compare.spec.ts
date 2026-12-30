import type { PypiArchiveEntry } from '#shared/pypi/archive'
import { describe, expect, it } from 'vitest'
import { comparePypiReleases, diffPypiFile, type PypiComparedRelease } from '#shared/pypi/compare'

function release(
  version: string,
  files: Record<string, [size: number, checksum: number]>,
  requiresDist: string[] | null = null,
): PypiComparedRelease {
  return {
    version,
    requiresDist,
    entries: Object.entries(files).map(([path, [size, checksum]]) => ({
      path: `demo-${version}/${path}`,
      size,
      crc32: () => checksum,
      read: async () => new Uint8Array(size),
    })),
  }
}

describe('comparePypiReleases', () => {
  it('classifies files, including an edit that keeps the same size', () => {
    const { files, stats } = comparePypiReleases(
      'demo',
      release('1', {
        'gone.py': [1, 1],
        'grown.py': [1, 1],
        'same.py': [5, 7],
        'edited.py': [5, 1],
      }),
      release('2', {
        'new.py': [2, 2],
        'grown.py': [2, 2],
        'same.py': [5, 7],
        'edited.py': [5, 2],
      }),
    )

    expect(files).toEqual({
      added: [{ path: 'new.py', type: 'added', newSize: 2 }],
      removed: [{ path: 'gone.py', type: 'removed', oldSize: 1 }],
      modified: [
        { path: 'edited.py', type: 'modified', oldSize: 5, newSize: 5 },
        { path: 'grown.py', type: 'modified', oldSize: 1, newSize: 2 },
      ],
    })
    expect(stats).toEqual({
      totalFilesFrom: 4,
      totalFilesTo: 4,
      filesAdded: 1,
      filesRemoved: 1,
      filesModified: 2,
    })
  })

  it('reports the real totals when the file list is cut', () => {
    const many = Object.fromEntries(
      Array.from({ length: 2001 }, (_, index) => [`f${index}.py`, [1, 1] as [number, number]]),
    )
    const { files, stats, meta } = comparePypiReleases('demo', release('1', {}), release('2', many))

    expect(files.added).toHaveLength(2000)
    expect(stats.filesAdded).toBe(2001)
    expect(meta.warnings).toEqual(['Showing the first 2000 of 2001 changed files'])
  })

  it('compares requirements by normalized name and separates extras', () => {
    const { dependencyChanges } = comparePypiReleases(
      'demo',
      release('1', {}, [
        'asgiref>=3.8.1',
        'Typing_Extensions>=4',
        'numpy>=1.22; python_version < "3.11"',
        'numpy>=1.23; python_version >= "3.11"',
        'pytz',
        'argon2-cffi>=19.1.0; extra == "argon2"',
      ]),
      release('2', {}, [
        'asgiref>=3.9.1',
        'typing-extensions>=4',
        'numpy>=1.22; python_version < "3.11"',
        'numpy>=1.26; python_version >= "3.11"',
        'sqlparse',
        'argon2-cffi>=23.1.0; extra == "argon2"',
      ]),
    )

    expect(
      dependencyChanges.map(({ section, name, type, from, to }) => [section, name, type, from, to]),
    ).toEqual([
      ['dependencies', 'asgiref', 'updated', '>=3.8.1', '>=3.9.1'],
      [
        'dependencies',
        'numpy',
        'updated',
        '>=1.22; python_version < "3.11" | >=1.23; python_version >= "3.11"',
        '>=1.22; python_version < "3.11" | >=1.26; python_version >= "3.11"',
      ],
      ['dependencies', 'pytz', 'removed', '*', null],
      ['dependencies', 'sqlparse', 'added', null, '*'],
      [
        'optionalDependencies',
        'argon2-cffi',
        'updated',
        '>=19.1.0; extra == "argon2"',
        '>=23.1.0; extra == "argon2"',
      ],
    ])
    expect(dependencyChanges[0]?.semverDiff).toBe('minor')
  })

  it('ignores how each build tool writes the same requirement', () => {
    const { dependencyChanges } = comparePypiReleases(
      'demo',
      release('1', {}, [
        'charset-normalizer (<4,>=2)',
        'urllib3[socks,brotli] (>=1.21.1, <3)',
        'numpy>=1.22; python_version<"3.11"',
        'numpy>=1.23; python_version>="3.11"',
        "chardet (<6) ; extra == 'use_chardet_on_py3'",
        "win-inet-pton ; (sys_platform == 'win32') and extra == 'socks'",
      ]),
      release('2', {}, [
        'numpy>=1.23; python_version >= "3.11"',
        'numpy>=1.22; python_version < "3.11"',
        'charset_normalizer<4,>=2',
        'urllib3[brotli,socks]<3,>=1.21.1',
        'chardet<6; extra == "use-chardet-on-py3"',
        'win-inet-pton; sys_platform == "win32" and extra == "socks"',
      ]),
    )

    expect(dependencyChanges).toEqual([])
  })

  it('keeps source folders apart when only their suffix looks like wheel data', () => {
    const inputs = (version: string, checksum: number) =>
      release(version, { 'input-first.data/file': [1, checksum], 'input-second.data/file': [1, 1] })
    const { files, stats } = comparePypiReleases('demo', inputs('1', 1), inputs('2', 2))

    expect(files.modified.map(file => file.path)).toEqual(['input-first.data/file'])
    expect(stats.totalFilesTo).toBe(2)
  })

  it('reports a requirement that only changes its marker', () => {
    const { dependencyChanges } = comparePypiReleases(
      'demo',
      release('1', {}, [
        'tzdata; sys_platform == "win32"',
        'evdev; sys_platform in "linux;darwin"',
      ]),
      release('2', {}, ['tzdata', 'evdev; sys_platform in "linux;win32"']),
    )

    expect(dependencyChanges).toMatchObject([
      { name: 'evdev', type: 'updated' },
      { name: 'tzdata', type: 'updated', from: '*; sys_platform == "win32"', to: '*' },
    ])
  })

  it('matches wheel metadata across versions', () => {
    const wheel = (version: string, checksum: number) => ({
      ...release(version, {}),
      entries: release(version, {
        'demo.py': [1, 1],
        [`demo-${version}.dist-info/METADATA`]: [9, checksum],
        [`demo-${version}.dist-info/WHEEL`]: [1, 1],
      }).entries.map(entry => ({ ...entry, path: entry.path.replace(`demo-${version}/`, '') })),
    })
    const { files } = comparePypiReleases('demo', wheel('1', 1), wheel('2', 2))

    expect(files).toEqual({
      added: [],
      removed: [],
      modified: [{ path: 'demo-2.dist-info/METADATA', type: 'modified', oldSize: 9, newSize: 9 }],
    })
  })
})

describe('diffPypiFile', () => {
  const archive = (files: [path: string, content: string][]): PypiArchiveEntry[] =>
    files.map(([path, content]) => {
      const data = new TextEncoder().encode(content)
      return { path, size: data.length, crc32: () => 0, read: async () => data }
    })

  it('tells added, removed and missing files apart', async () => {
    const empty = archive([['other.py', '']])
    const full = archive([
      ['other.py', ''],
      ['demo.py', 'x = 1\n'],
    ])

    const added = await diffPypiFile(empty, full, 'demo.py')
    expect([added.type, added.hunks[0]?.lines[0]?.type]).toEqual(['add', 'insert'])
    const removed = await diffPypiFile(full, empty, 'demo.py')
    expect([removed.type, removed.hunks[0]?.lines[0]?.type]).toEqual(['delete', 'delete'])
    await expect(diffPypiFile(empty, empty, 'demo.py')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('does not decode a binary file as text', async () => {
    const result = await diffPypiFile(
      archive([['django.mo', 'a\0b']]),
      archive([['django.mo', 'a\0c']]),
      'django.mo',
    )

    expect(result).toEqual({ type: 'modify', binary: true, hunks: [] })
  })

  it('reads the last copy of a repeated path, as extracting the archive would', async () => {
    const { hunks } = await diffPypiFile(
      archive([['demo.py', 'old\n']]),
      archive([
        ['demo.py', 'old\n'],
        ['demo.py', 'new\n'],
      ]),
      'demo.py',
      { mergeModifiedLines: false },
    )

    expect(hunks[0]?.lines.map(line => line.content[0]?.value)).toEqual(['old', 'new'])
  })
})
