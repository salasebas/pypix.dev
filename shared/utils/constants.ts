import * as dev from '../types/lexicons/dev'

// Duration
export const CACHE_MAX_AGE_ONE_MINUTE = 60
export const CACHE_MAX_AGE_FIVE_MINUTES = 60 * 5
export const CACHE_MAX_AGE_ONE_HOUR = 60 * 60
export const CACHE_MAX_AGE_ONE_DAY = 60 * 60 * 24
export const CACHE_MAX_AGE_ONE_YEAR = 60 * 60 * 24 * 365

// API Strings
export const NPMX_SITE = 'https://pypix.dev'
export const NPMX_DOCS_SITE = 'https://docs.pypix.dev'
export const NPMX_DID = 'did:plc:u5zp7npt5kpueado77kuihyz'
export const BLUESKY_API = 'https://public.api.bsky.app'
export const BLUESKY_COMMENTS_REQUEST = '/api/atproto/bluesky-comments'
export const PYPI_BASE = 'https://pypi.org'
export const PYPI_JSON_API = 'https://pypi.org/pypi'
export const PYPISTATS_API = 'https://pypistats.org/api'
export const NPM_REGISTRY = 'https://registry.npmjs.org'
export const NPM_API = 'https://api.npmjs.org'
export const MICROLINK_API = 'https://api.microlink.io'
// Repo: https://tangled.org/baileytownsend.dev/npmx-likes-leaderboard
export const LIKES_LEADERBOARD_API_URL =
  'https://npmx-likes-leaderboard-api-production.up.railway.app/api/leaderboard/likes'
// Error Messages
export const ERROR_PACKAGE_ANALYSIS_FAILED = 'Failed to analyze package.'
export const ERROR_PACKAGE_VERSION_AND_FILE_FAILED = 'Version and file path are required.'
export const ERROR_PACKAGE_REQUIREMENTS_FAILED =
  'Package name, version, and file path are required.'
export const ERROR_BLUESKY_URL_FAILED =
  'Invalid Bluesky URL format. Expected: https://bsky.app/profile/HANDLE/post/POST_ID'
export const ERROR_FILE_LIST_FETCH_FAILED = 'Failed to fetch file list.'
export const ERROR_CALC_INSTALL_SIZE_FAILED = 'Failed to calculate install size.'
export const NPM_MISSING_README_SENTINEL = 'ERROR: No README data found!'
/** The npm registry truncates the packument readme field at 65,536 characters (2^16) */
export const NPM_README_TRUNCATION_THRESHOLD = 64_000
export const ERROR_JSR_FETCH_FAILED = 'Failed to fetch package from JSR registry.'
export const ERROR_NPM_FETCH_FAILED = 'Failed to fetch package from PyPI registry.'
export const ERROR_PDS_FETCH_FAILED = 'Failed to fetch PDS repos.'
export const ERROR_PROVENANCE_FETCH_FAILED = 'Failed to fetch provenance.'
export const UNSET_NUXT_SESSION_PASSWORD = 'NUXT_SESSION_PASSWORD not set'
export const ERROR_SUGGESTIONS_FETCH_FAILED = 'Failed to fetch suggestions.'
export const ERROR_SKILLS_FETCH_FAILED = 'Failed to fetch skills.'
export const ERROR_SKILL_NOT_FOUND = 'Skill not found.'
export const ERROR_SKILL_FILE_NOT_FOUND = 'Skill file not found.'
export const ERROR_GRAVATAR_FETCH_FAILED = 'Failed to fetch Gravatar profile.'
export const ERROR_GRAVATAR_EMAIL_UNAVAILABLE = "User's email not accessible."
export const ERROR_NEED_REAUTH = 'User needs to reauthenticate'

// microcosm services
export const CONSTELLATION_HOST = 'constellation.microcosm.blue'
export const SLINGSHOT_HOST = 'slingshot.microcosm.blue'

// ATProtocol
// References used to link packages to things that are not inherently atproto
export const PACKAGE_SUBJECT_REF = (packageName: string) =>
  `https://pypix.dev/package/${packageName}`
// OAuth scopes as we add new ones we need to check these on certain actions. If not redirect the user to login again to upgrade the scopes
export const LIKES_SCOPE = `repo:${dev.npmx.feed.like.$nsid}`
export const PROFILE_SCOPE = `repo:${dev.npmx.actor.profile.$nsid}`
export const NPMX_DEV_DID = 'did:plc:u5zp7npt5kpueado77kuihyz'
export const TID_CLOCK_ID = 3

// Theming
export const ACCENT_COLOR_IDS = [
  'python',
  'menta',
  'iris',
  'sky',
  'coral',
  'amber',
  'emerald',
  'violet',
  'magenta',
  'neutral',
] as const

export type AccentColorId = (typeof ACCENT_COLOR_IDS)[number]

export const ACCENT_COLORS = {
  light: {
    python: 'oklch(0.46806 0.12142 253.66756)',
    menta: 'oklch(0.45977 0.09201 169.02155)',
    iris: 'oklch(0.4739 0.1931 292.50667)',
    coral: 'oklch(0.50734 0.15202 30.50941)',
    sky: 'oklch(0.53 0.16 247.27)',
    amber: 'oklch(0.58 0.18 46.34)',
    emerald: 'oklch(0.51 0.13 162.4)',
    violet: 'oklch(0.56 0.13 282.067)',
    magenta: 'oklch(0.56 0.14 325)',
    neutral: 'oklch(0.145 0 0)',
  },
  dark: {
    python: 'oklch(0.88242 0.14938 89.63289)',
    menta: 'oklch(0.8628 0.14114 165.14146)',
    iris: 'oklch(0.76148 0.14214 298.80481)',
    coral: 'oklch(0.76861 0.13864 34.26696)',
    sky: 'oklch(0.787 0.128 230.318)',
    amber: 'oklch(0.828 0.165 84.429)',
    emerald: 'oklch(0.792 0.153 166.95)',
    violet: 'oklch(0.78 0.148 286.067)',
    magenta: 'oklch(0.78 0.15 330)',
    neutral: 'oklch(1 0 0)',
  },
} as const satisfies Record<'light' | 'dark', Record<AccentColorId, string>>

export const BACKGROUND_THEMES = {
  python: 'oklch(0.44332 0.07033 250.33282)',
  menta: 'oklch(0.49359 0.0797 171.81054)',
  iris: 'oklch(0.49726 0.09798 295.22465)',
  coral: 'oklch(0.50368 0.09098 30.52761)',
  neutral: 'oklch(0.555 0 0)',
  stone: 'oklch(0.555 0.013 58.123)',
  zinc: 'oklch(0.555 0.016 285.931)',
  slate: 'oklch(0.555 0.046 257.407)',
  black: 'oklch(0.4 0 0)',
} as const

// INFO: Regex for capture groups
export const BLUESKY_URL_EXTRACT_REGEX = /profile\/([^/]+)\/post\/([^/]+)/
export const BSKY_POST_AT_URI_REGEX =
  /^at:\/\/(did:[a-z]+:[\w.:%-]+)\/app\.bsky\.feed\.post\/([a-z0-9]+)$/
export const BLOG_META_TAG_REGEX =
  /<meta[^>]*(?:property|name)=["']([^"']+)["'][^>]*content=["']([^"']+)["'][^>]*>/gi
export const META_TAG_TITLE_REGEX = /<title>([^<]*)<\/title>/i
