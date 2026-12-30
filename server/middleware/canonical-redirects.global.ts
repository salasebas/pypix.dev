import { normalizePypiName } from '#shared/utils/pypi'

/**
 * Redirect legacy/shorthand URLs to canonical paths.
 *
 * Handled here:
 * - /@org/pkg or /pkg           → /package/@org/pkg or /package/pkg
 * - /@org/pkg/v/ver or /pkg@ver → /package/@org/pkg/v/ver or /package/pkg/v/ver
 * - /@org                       → /org/org
 * - /package-docs/pkg/v/ver, /docs/pkg/v/ver, /package/docs/pkg/v/ver → /package/pkg/v/ver
 *
 * Handled via route aliases (not here):
 * - /package/code/* → /package-code/*
 * - /code/*         → /package-code/*
 */
const pages = [
  '/200.html',
  '/opensearch.xml',
  '/about',
  '/accessibility',
  '/blog',
  '/brand',
  '/compare',
  '/org',
  '/package',
  '/package-code',
  '/pds',
  '/privacy',
  '/publishing',
  '/search',
  '/settings',
  '/translation-status',
  '/recharging',
]

const cacheControl = 's-maxage=3600, stale-while-revalidate=36000'

const legacyDocsPath =
  /^\/(?:package-docs|docs|package\/docs(?!\/versions$))\/(?<name>[a-z0-9](?:[\w.-]*[a-z0-9])?)(?<version>\/v\/[^/]+)?$/i

export default defineEventHandler(async event => {
  const { pathname, search } = getRequestURL(event)
  const legacyDocs = pathname.match(legacyDocsPath)?.groups
  if (legacyDocs?.name) {
    setHeader(event, 'cache-control', cacheControl)
    return sendRedirect(
      event,
      `/package/${normalizePypiName(legacyDocs.name)}${legacyDocs.version ?? ''}${search}`,
      301,
    )
  }
  const project = pathname.match(/^\/package\/([a-z0-9](?:[\w.-]*[a-z0-9])?)(?=\/|$)/i)?.[1]
  if (project && project !== normalizePypiName(project)) {
    const target = pathname.replace('/package/' + project, '/package/' + normalizePypiName(project))
    return sendRedirect(event, target + search, 308)
  }
  if (/^\/[^/\\].*\/$/.test(pathname)) {
    return sendRedirect(event, pathname.replace(/\/+$/, '') + search, 308)
  }

  const routeRules = getRouteRules(event)
  if (Object.keys(routeRules).length > 1) {
    return
  }

  const [path = '/', query] = event.path.split('?')

  // username
  if (path.startsWith('/~') || path.startsWith('/_')) {
    return
  }

  if (pages.some(page => path === page || path.startsWith(page + '/'))) {
    return
  }

  // /@org/pkg or /pkg → /package/org/pkg or /package/pkg
  let pkgMatch = path.match(/^\/(?:(?<org>@[^/]+)\/)?(?<name>[^/@]+)$/)
  if (pkgMatch?.groups) {
    const args = [pkgMatch.groups.org, pkgMatch.groups.name].filter(Boolean).join('/')
    setHeader(event, 'cache-control', cacheControl)
    return sendRedirect(event, `/package/${args}` + (query ? '?' + query : ''), 301)
  }

  // /@org/pkg/v/version or /@org/pkg@version → /package/org/pkg/v/version
  // /pkg/v/version or /pkg@version → /package/pkg/v/version
  const pkgVersionMatch =
    path.match(/^\/(?:(?<org>@[^/]+)\/)?(?<name>[^/@]+)\/v\/(?<version>[^/]+)$/) ||
    path.match(/^\/(?:(?<org>@[^/]+)\/)?(?<name>[^/@]+)@(?<version>[^/]+)$/)

  if (pkgVersionMatch?.groups) {
    const args = [pkgVersionMatch.groups.org, pkgVersionMatch.groups.name].filter(Boolean).join('/')
    setHeader(event, 'cache-control', cacheControl)
    return sendRedirect(
      event,
      `/package/${args}/v/${pkgVersionMatch.groups.version}` + (query ? '?' + query : ''),
      301,
    )
  }

  // /@org → /org/org
  const orgMatch = path.match(/^\/@(?<org>[^/]+)$/)
  if (orgMatch?.groups) {
    setHeader(event, 'cache-control', cacheControl)
    return sendRedirect(event, `/org/${orgMatch.groups.org}` + (query ? '?' + query : ''), 301)
  }
})
