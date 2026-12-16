import type { FetchOptions } from 'ofetch'

const publicRepoEndpoints = [
  /^https:\/\/ungh\.cc\/repos\/[\w.-]+\/[\w.-]+$/,
  /^https:\/\/gitlab\.com\/api\/v4\/projects\/[\w.-]+(?:%2F[\w.-]+)+$/,
  /^https:\/\/api\.bitbucket\.org\/2\.0\/repositories\/[\w.-]+\/[\w.-]+$/,
  /^https:\/\/codeberg\.org\/api\/v1\/repos\/[\w.-]+\/[\w.-]+$/,
  /^https:\/\/gitee\.com\/api\/v5\/repos\/[\w.-]+\/[\w.-]+$/,
]

export function isPublicRepoRequest(url: string, options: FetchOptions) {
  return (
    publicRepoEndpoints.some(endpoint => endpoint.test(url)) &&
    Object.keys(options).every(key => key === 'signal' || key === 'headers') &&
    [...new Headers(options.headers).keys()].every(key => key === 'user-agent')
  )
}
