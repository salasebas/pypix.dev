import { createError, type H3Event } from 'h3'
import { hash } from 'ohash'
import * as v from 'valibot'
import type { ReleaseNotes } from '#shared/types/release-notes'
import { CACHE_MAX_AGE_ONE_DAY, CACHE_MAX_AGE_ONE_HOUR } from '#shared/utils/constants'
import {
  GIT_PROVIDER_API_ORIGINS,
  GITLAB_HOSTS,
  parseRepositoryInfo,
  type RepoRef,
  type RepositoryInfo,
} from '#shared/utils/git-providers'
import { matchReleaseTag } from '#shared/utils/release-tags'
import { findPypiRepositoryUrl } from '#server/utils/pypi-package'
import { fetchPypiProject } from '#server/utils/pypi-metadata'
import { renderReadmeHtml } from '#server/utils/readme'

interface Release {
  tag: string
  markdown: string
  prerelease: boolean
}

interface Forge {
  listUrl: string
  tagUrl(tag: string): string
  releaseUrl(tag: string): string
  treeUrl(tag: string): string
}

const RETRY_DELAY_MS = 60_000
const text = v.optional(v.nullable(v.string()))
const flag = v.optional(v.boolean(), false)

const ReleaseSchema = v.union([
  v.pipe(
    v.object({ tag: v.string(), markdown: text, prerelease: flag, draft: flag }),
    v.transform(({ tag, markdown, prerelease, draft }) => ({
      draft,
      release: {
        tag,
        markdown: markdown ?? '',
        prerelease,
      } satisfies Release,
    })),
  ),
  v.pipe(
    v.object({
      tag_name: v.string(),
      body: text,
      description: text,
      prerelease: flag,
      draft: flag,
    }),
    v.transform(data => ({
      draft: data.draft,
      release: {
        tag: data.tag_name,
        markdown: data.body ?? data.description ?? '',
        prerelease: data.prerelease,
      } satisfies Release,
    })),
  ),
])
const ReleaseListSchema = v.union([
  v.array(ReleaseSchema),
  v.pipe(
    v.object({ releases: v.array(ReleaseSchema) }),
    v.transform(({ releases }) => releases),
  ),
])

function getForge(ref: RepoRef): Forge | null {
  const segments = [...ref.owner.split('/'), ref.repo]
  if (segments.some(segment => !/^[\w.-]+$/.test(segment) || /^\.+$/.test(segment))) return null
  const path = segments.join('/')
  const encode = encodeURIComponent

  if (ref.provider === 'github') {
    const web = `https://github.com/${path}`
    return {
      listUrl: `${GIT_PROVIDER_API_ORIGINS.github}/repos/${path}/releases`,
      tagUrl: tag => `https://api.github.com/repos/${path}/releases/tags/${encode(tag)}`,
      releaseUrl: tag => `${web}/releases/tag/${encode(tag)}`,
      treeUrl: tag => `${web}/tree/${encode(tag)}`,
    }
  }
  if (ref.provider === 'codeberg') {
    const api = `${GIT_PROVIDER_API_ORIGINS.codeberg}/api/v1/repos/${path}/releases`
    const web = `https://codeberg.org/${path}`
    return {
      listUrl: `${api}?limit=50`,
      tagUrl: tag => `${api}/tags/${encode(tag)}`,
      releaseUrl: tag => `${web}/releases/tag/${encode(tag)}`,
      treeUrl: tag => `${web}/src/tag/${encode(tag)}`,
    }
  }
  const host = ref.host?.replace(/^www\./, '')
  if (ref.provider === 'gitlab' && host && GITLAB_HOSTS.includes(host)) {
    const api = `https://${host}/api/v4/projects/${encode(path)}/releases`
    const web = `https://${host}/${path}`
    return {
      listUrl: `${api}?per_page=50`,
      tagUrl: tag => `${api}/${encode(tag)}`,
      releaseUrl: tag => `${web}/-/releases/${encode(tag)}`,
      treeUrl: tag => `${web}/-/tree/${encode(tag)}`,
    }
  }
  return null
}

const pausedUntil = new Map<string, number>()

function unavailable() {
  return createError({ statusCode: 503, message: 'Release notes are unavailable' })
}

function getResumeTime(headers: Headers) {
  const retryAfter = headers.get('Retry-After') ?? ''
  const reset = Number(headers.get('X-RateLimit-Reset') ?? headers.get('RateLimit-Reset')) * 1000
  const resume = /^\d+$/.test(retryAfter)
    ? Date.now() + Number(retryAfter) * 1000
    : Date.parse(retryAfter) || reset
  return Math.max(resume, Date.now() + RETRY_DELAY_MS)
}

async function requestForge<T>(
  url: string,
  schema: v.GenericSchema<unknown, T>,
): Promise<T | null> {
  const { origin } = new URL(url)
  if ((pausedUntil.get(origin) ?? 0) > Date.now()) throw unavailable()

  const options: RequestInit = {
    headers: { 'Accept': 'application/json', 'User-Agent': 'pypix.dev package page' },
    signal: AbortSignal.timeout(10_000),
    redirect: 'manual',
  }
  let response = await fetch(url, options)
  const location = response.headers.get('Location')
  if (response.status >= 300 && response.status < 400 && location) {
    const target = new URL(location, url)
    if (target.origin !== origin) throw unavailable()
    response = await fetch(target.href, options)
  }
  if (response.status === 404) return null
  if (
    response.status === 429 ||
    (response.status === 403 && response.headers.get('X-RateLimit-Remaining') === '0')
  )
    pausedUntil.set(origin, getResumeTime(response.headers))
  if (!response.ok) throw unavailable()
  const result = v.safeParse(schema, await response.json())
  if (!result.success) throw unavailable()
  return result.output
}

const listReleases = defineCachedFunction(
  async (_event: H3Event, url: string): Promise<Release[]> => {
    const items = (await requestForge(url, ReleaseListSchema)) ?? []
    return items.flatMap(item => (item.draft ? [] : item.release))
  },
  {
    name: 'git-releases',
    maxAge: CACHE_MAX_AGE_ONE_HOUR,
    swr: false,
    getKey: (_event, url) => hash(url),
  },
)

const fetchTaggedRelease = defineCachedFunction(
  async (_event: H3Event, url: string): Promise<{ release: Release | null }> => {
    return { release: (await requestForge(url, ReleaseSchema))?.release ?? null }
  },
  {
    name: 'git-release',
    maxAge: CACHE_MAX_AGE_ONE_HOUR,
    swr: false,
    getKey: (_event, url) => hash(url),
  },
)

const renderReleaseNotes = defineCachedFunction(
  async (_event: H3Event, markdown: string, repository?: RepositoryInfo) => {
    const { html } = await renderReadmeHtml(markdown, undefined, repository)
    return html.replace(/( id="| href="#)user-content-/g, '$1release-notes-')
  },
  {
    name: 'release-notes',
    maxAge: 7 * CACHE_MAX_AGE_ONE_DAY,
    swr: false,
    getKey: (event, markdown, repository) =>
      hash([markdown, repository, useRuntimeConfig(event).imageProxySecret]),
  },
)

async function findRelease(
  event: H3Event,
  forge: Forge,
  releases: Release[],
  target: Parameters<typeof matchReleaseTag>[1],
) {
  const { tag, lookups } = matchReleaseTag(
    releases.map(release => release.tag),
    target,
  )
  if (tag) return releases.find(release => release.tag === tag)
  if (!releases.length) return
  for (const lookup of lookups) {
    const { release } = await fetchTaggedRelease(event, forge.tagUrl(lookup))
    if (release) return release
  }
}

export async function fetchReleaseNotes(
  event: H3Event,
  name: string,
  version: string,
): Promise<ReleaseNotes> {
  const { info } = await fetchPypiProject(name, version)
  const source =
    findPypiRepositoryUrl(info) ?? findPypiRepositoryUrl((await fetchPypiProject(name)).info)
  const repository = parseRepositoryInfo(source)
  const forge = repository && getForge(repository)
  if (!forge) return { status: 'unsupported' }

  const { provider, repo, directory } = repository
  const releases = await listReleases(event, forge.listUrl)
  const release = await findRelease(event, forge, releases, {
    packageName: info.name,
    repositoryName: repo,
    version: info.version,
  })
  if (!release) {
    const latest = releases.find(item => !item.prerelease) ?? releases[0]
    return {
      status: 'unmatched',
      provider,
      latest: latest ? { tag: latest.tag, url: forge.releaseUrl(latest.tag) } : null,
    }
  }

  const { tag, markdown } = release
  const taggedRepository = parseRepositoryInfo({ url: forge.treeUrl(tag), directory })
  return {
    status: 'matched',
    provider,
    tag,
    url: forge.releaseUrl(tag),
    markdown,
    html: markdown.trim() ? await renderReleaseNotes(event, markdown, taggedRepository) : '',
  }
}
