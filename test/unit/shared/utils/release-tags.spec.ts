import { describe, expect, it } from 'vitest'
import { canonicalizePypiVersion, matchReleaseTag } from '#shared/utils/release-tags'

describe('canonicalizePypiVersion', () => {
  it.each([
    ['1.0', 'v1.0.0'],
    ['2026.1.31', '2026.01.31'],
    ['2.6.0rc1', '2.6.0-rc.1'],
    ['1.0a0', '1.0alpha'],
    ['1.0.post1', '1.0-1'],
    ['1.0.dev3', '1.0-dev3'],
    ['1!2.0', '1!2'],
    ['1.0+ubuntu.1', '1.0+ubuntu-1'],
  ])('treats %s and %s as the same version', (first, second) => {
    expect(canonicalizePypiVersion(first)).toBe(canonicalizePypiVersion(second))
    expect(canonicalizePypiVersion(first)).not.toBeNull()
  })

  it.each([
    ['1.0', '1.0rc1'],
    ['1.0', '1.0.post1'],
    ['1.0', '1.0.1'],
    ['1.0', '10'],
    ['1.0', '1!1.0'],
  ])('keeps %s and %s apart', (first, second) => {
    expect(canonicalizePypiVersion(first)).not.toBe(canonicalizePypiVersion(second))
  })
})

describe('matchReleaseTag', () => {
  const match = (tags: string[], packageName: string, version: string, repositoryName = 'repo') =>
    matchReleaseTag(tags, { packageName, repositoryName, version })

  it.each([
    [['v2.34.2', 'v2.32.5'], 'requests', '2.32.5', 'v2.32.5'],
    [['3.1.3', '3.1.2'], 'flask', '3.1.3', '3.1.3'],
    [['release-1.2.0'], 'demo', '1.2', 'release-1.2.0'],
    [['v1.0', '1.0-1'], 'demo', '1.0.post1', '1.0-1'],
    [['v1.0.0', 'v1.0'], 'demo', '1.0', 'v1.0'],
    [['lxml-6.1.3-1', 'lxml-6.1.3'], 'lxml', '6.1.3', 'lxml-6.1.3'],
    [
      ['langchain==1.9.8', 'langchain-core==1.9.8'],
      'langchain-core',
      '1.9.8',
      'langchain-core==1.9.8',
    ],
    [
      ['google-cloud-storage-v3.18.2'],
      'google-cloud-storage',
      '3.18.2',
      'google-cloud-storage-v3.18.2',
    ],
    [['azure_core_1.2.0'], 'azure-core', '1.2.0', 'azure_core_1.2.0'],
  ])('finds a release in %o for %s %s', (tags, name, version, expected) => {
    expect(match(tags, name, version).tag).toBe(expected)
  })

  it.each([
    ['a prerelease', ['v2.0.0rc1'], 'demo', '2.0.0'],
    ['a longer version', ['v2.0.10'], 'demo', '2.0.1'],
    ['another package', ['other==2.0.0'], 'demo', '2.0.0'],
    ['the latest release', ['0.0.14'], 'boto3', '1.45.11'],
    ['a tag without a version', ['nightly', '2024-01-02'], 'demo', '2024.1.2'],
  ])('does not match %s', (_, tags, name, version) => {
    expect(match(tags, name, version).tag).toBeNull()
  })

  it('rejects an unprefixed tag in a repository that names packages in its tags', () => {
    const tags = ['langchain-core==0.3.0', 'v0.2.1']
    expect(match(tags, 'langchain-core', '0.2.1', 'langchain')).toEqual({
      tag: null,
      lookups: ['langchain-core==0.2.1'],
    })
    expect(match(tags, 'langchain', '0.2.1', 'langchain').tag).toBe('v0.2.1')
  })

  it('looks up older releases with the tag styles the repository uses', () => {
    expect(match(['v2.34.2'], 'requests', '2.20.0').lookups).toEqual(['v2.20.0', '2.20.0'])
    expect(match(['azure_core_2', 'v1'], 'azure-core', '1')).toEqual({
      tag: null,
      lookups: ['azure_core_1'],
    })
    expect(match(['azure_core_2.0'], 'azure-core', '1.0').lookups).toEqual(['azure_core_1.0'])
    expect(match(['azure-core_1.0.0'], 'azure-storage-blob', '12.31.1').lookups).toEqual([
      'azure-storage-blob_12.31.1',
    ])
  })
})
