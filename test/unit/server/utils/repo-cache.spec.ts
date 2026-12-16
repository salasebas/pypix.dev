import { describe, expect, it } from 'vitest'
import { isPublicRepoRequest } from '#server/utils/repo-cache'

describe('shared repository cache', () => {
  const url = 'https://ungh.cc/repos/psf/requests'

  it.each([
    url,
    'https://gitlab.com/api/v4/projects/group%2Fsubgroup%2Fproject',
    'https://api.bitbucket.org/2.0/repositories/team/example',
    'https://codeberg.org/api/v1/repos/team/example',
    'https://gitee.com/api/v5/repos/team/example',
  ])('shares anonymous metadata from %s', endpoint => {
    expect(
      isPublicRepoRequest(endpoint, {
        headers: { 'User-Agent': 'npmx' },
        signal: new AbortController().signal,
      }),
    ).toBe(true)
  })

  it.each([
    url + '?token=private',
    url + '/issues',
    'https://ungh.cc.example/repos/team/example',
    'https://user@ungh.cc/repos/team/example',
  ])('excludes %s', endpoint => {
    expect(isPublicRepoRequest(endpoint, {})).toBe(false)
  })

  it('excludes authenticated and customizable requests', () => {
    expect(isPublicRepoRequest(url, { headers: { Authorization: 'Bearer private' } })).toBe(false)
    expect(isPublicRepoRequest(url, { onRequest: () => {} })).toBe(false)
  })
})
