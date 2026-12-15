import * as v from 'valibot'
import { hash } from 'ohash'
import { createError, getRouterParam, getQuery, setHeader, type H3Event } from 'h3'
import { PackageRouteParamsSchema } from '#shared/schemas/package'
import { CACHE_MAX_AGE_ONE_HOUR, ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { fetchNpmPackage } from '#server/utils/npm'
import { assertValidPackageName } from '#shared/utils/npm'
import { fetchPackageWithTypesAndFiles } from '#server/utils/file-tree'
import { handleApiError } from '#server/utils/error-handler'

const NPM_DOWNLOADS_API = 'https://api.npmjs.org/downloads/point'
const OSV_QUERY_API = 'https://api.osv.dev/v1/query'
const BUNDLEPHOBIA_API = 'https://bundlephobia.com/api/size'

const SafeStringSchema = v.pipe(v.string(), v.regex(/^[^<>"&]*$/, 'Invalid characters'))
const SafeColorSchema = v.pipe(
  v.string(),
  v.transform(value => (value.startsWith('#') ? value : `#${value}`)),
  v.hexColor(),
)

const QUERY_SCHEMA = v.object({
  name: v.optional(v.string()),
  label: v.optional(SafeStringSchema),
  value: v.optional(SafeStringSchema),
  color: v.optional(SafeColorSchema),
  labelColor: v.optional(SafeColorSchema),
})

const COLORS = {
  blue: '#3b82f6',
  green: '#22c55e',
  purple: '#a855f7',
  orange: '#f97316',
  red: '#ef4444',
  cyan: '#06b6d4',
  slate: '#64748b',
  yellow: '#eab308',
  black: '#0a0a0a',
  white: '#ffffff',
}

const BADGE_PADDING_X = 8
const MIN_BADGE_TEXT_WIDTH = 40
const SHIELDS_LABEL_PADDING_X = 5

const NARROW_CHARS = new Set([' ', '!', '"', "'", '(', ')', '*', ',', '-', '.', ':', ';', '|'])
const MEDIUM_CHARS = new Set([
  '#',
  '$',
  '+',
  '/',
  '<',
  '=',
  '>',
  '?',
  '@',
  '[',
  '\\',
  ']',
  '^',
  '_',
  '`',
  '{',
  '}',
  '~',
])

function estimateTextWidth(text: string, style: 'default' | 'shieldsio'): number {
  let totalWidth = 0

  for (const character of text) {
    if (NARROW_CHARS.has(character)) {
      totalWidth += 3
      continue
    }

    if (MEDIUM_CHARS.has(character)) {
      totalWidth += 5
      continue
    }

    if (/\d/.test(character)) {
      totalWidth += 6
      continue
    }

    if (/[A-Z]/.test(character)) {
      totalWidth += 7
      continue
    }

    totalWidth += style === 'shieldsio' ? 5.5 : 6
  }

  return Math.max(1, Math.round(totalWidth))
}

function escapeXML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function getContrastTextColor(bgHex: string): string {
  let clean = bgHex.replace('#', '')
  if (clean.length === 3)
    clean = clean[0]! + clean[0]! + clean[1]! + clean[1]! + clean[2]! + clean[2]!
  if (!/^[0-9a-f]{6}$/i.test(clean)) return '#ffffff'
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
  // threshold where contrast ratio with white equals contrast ratio with black
  return luminance > 0.179 ? '#000000' : '#ffffff'
}

function renderDefaultBadgeSvg(params: {
  finalColor: string
  finalLabel: string
  finalLabelColor: string
  finalValue: string
  labelTextColor: string
  valueTextColor: string
}): string {
  const { finalColor, finalLabel, finalLabelColor, finalValue, labelTextColor, valueTextColor } =
    params
  const leftTextLength = finalLabel.trim() ? estimateTextWidth(finalLabel, 'default') : 0
  const rightTextLength = estimateTextWidth(finalValue, 'default')
  const leftWidth = leftTextLength
    ? Math.max(MIN_BADGE_TEXT_WIDTH, leftTextLength + BADGE_PADDING_X * 2)
    : 0
  const rightWidth = Math.max(MIN_BADGE_TEXT_WIDTH, rightTextLength + BADGE_PADDING_X * 2)
  const totalWidth = leftWidth + rightWidth
  const height = 20
  const escapedLabel = escapeXML(finalLabel)
  const escapedValue = escapeXML(finalValue)

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" role="img" aria-label="${escapedLabel}: ${escapedValue}">
  <clipPath id="r">
    <rect width="${totalWidth}" height="${height}" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="${height}" fill="${finalLabelColor}"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="${height}" fill="${finalColor}"/>
  </g>
  <g text-anchor="middle" font-family="Geist, system-ui, -apple-system, sans-serif" font-size="11">
    <text x="${leftWidth / 2}" y="14" textLength="${leftTextLength}" lengthAdjust="spacingAndGlyphs" fill="${labelTextColor}">${escapedLabel}</text>
    <text x="${leftWidth + rightWidth / 2}" y="14" textLength="${rightTextLength}" lengthAdjust="spacingAndGlyphs" fill="${valueTextColor}">${escapedValue}</text>
  </g>
</svg>
  `.trim()
}

function renderShieldsBadgeSvg(params: {
  finalColor: string
  finalLabel: string
  finalLabelColor: string
  finalValue: string
  labelTextColor: string
  valueTextColor: string
}): string {
  const { finalColor, finalLabel, finalLabelColor, finalValue, labelTextColor, valueTextColor } =
    params
  const hasLabel = finalLabel.trim().length > 0

  const leftTextLength = hasLabel ? estimateTextWidth(finalLabel, 'shieldsio') : 0
  const rightTextLength = estimateTextWidth(finalValue, 'shieldsio')
  const leftWidth = hasLabel ? leftTextLength + SHIELDS_LABEL_PADDING_X * 2 : 0
  const rightWidth = rightTextLength + SHIELDS_LABEL_PADDING_X * 2
  const totalWidth = leftWidth + rightWidth
  const height = 20
  const escapedLabel = escapeXML(finalLabel)
  const escapedValue = escapeXML(finalValue)
  const title = `${escapedLabel}: ${escapedValue}`

  const leftCenter = Math.round((leftWidth / 2) * 10)
  const rightCenter = Math.round((leftWidth + rightWidth / 2) * 10)
  const leftTextLengthAttr = leftTextLength * 10
  const rightTextLengthAttr = rightTextLength * 10

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" role="img" aria-label="${title}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="${totalWidth}" height="${height}" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="${height}" fill="${finalLabelColor}"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="${height}" fill="${finalColor}"/>
    <rect width="${totalWidth}" height="${height}" fill="url(#s)"/>
  </g>
  <g text-anchor="middle" font-family="Verdana, Geneva, DejaVu Sans, sans-serif" text-rendering="geometricPrecision" font-size="110">
    <text aria-hidden="true" x="${leftCenter}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${leftTextLengthAttr}">${escapedLabel}</text>
    <text x="${leftCenter}" y="140" transform="scale(.1)" fill="${labelTextColor}" textLength="${leftTextLengthAttr}">${escapedLabel}</text>
    <text aria-hidden="true" x="${rightCenter}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${rightTextLengthAttr}">${escapedValue}</text>
    <text x="${rightCenter}" y="140" transform="scale(.1)" fill="${valueTextColor}" textLength="${rightTextLengthAttr}">${escapedValue}</text>
  </g>
</svg>
  `.trim()
}

function formatBytes(bytes: number): string {
  if (!+bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  const value = parseFloat((bytes / Math.pow(k, i)).toFixed(2))
  return `${value} ${sizes[i]}`
}

function formatNumber(num: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', compactDisplay: 'short' }).format(
    num,
  )
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getLatestVersion(pkgData: globalThis.Packument): string | undefined {
  return pkgData['dist-tags']?.latest
}

async function fetchDownloads(
  packageName: string,
  period: 'last-day' | 'last-week' | 'last-month' | 'last-year',
): Promise<number> {
  try {
    const response = await fetch(`${NPM_DOWNLOADS_API}/${period}/${packageName}`)
    const data = await response.json()
    return data.downloads ?? 0
  } catch {
    return 0
  }
}

async function fetchVulnerabilities(packageName: string, version: string): Promise<number> {
  try {
    const response = await fetch(OSV_QUERY_API, {
      method: 'POST',
      body: JSON.stringify({
        version,
        package: { name: packageName, ecosystem: 'npm' },
      }),
    })
    const data = await response.json()
    return data.vulns?.length ?? 0
  } catch {
    return 0
  }
}

async function fetchInstallSize(packageName: string, version: string): Promise<number | null> {
  try {
    const response = await fetch(`${BUNDLEPHOBIA_API}?package=${packageName}@${version}`)
    const data = await response.json()
    return data.size ?? null
  } catch {
    return null
  }
}

const badgeStrategies = {
  'name': async (pkgData: globalThis.Packument) => {
    return { label: 'npm', value: pkgData.name, color: COLORS.slate }
  },

  'version': async (pkgData: globalThis.Packument, requestedVersion?: string) => {
    const version = requestedVersion ?? getLatestVersion(pkgData) ?? 'unknown'
    return {
      label: 'version',
      value: version === 'unknown' ? version : `v${version}`,
      color: COLORS.blue,
    }
  },

  'license': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const versionData = latest ? pkgData.versions?.[latest] : undefined
    const value = versionData?.license ?? 'unknown'
    return { label: 'license', value, color: COLORS.green }
  },

  'size': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const versionData = latest ? pkgData.versions?.[latest] : undefined
    let bytes = versionData?.dist?.unpackedSize ?? 0
    if (latest) {
      const installSize = await fetchInstallSize(pkgData.name, latest)
      if (installSize !== null) bytes = installSize
    }
    return { label: 'install size', value: formatBytes(bytes), color: COLORS.purple }
  },

  'downloads': async (pkgData: globalThis.Packument) => {
    const count = await fetchDownloads(pkgData.name, 'last-month')
    return { label: 'downloads/mo', value: formatNumber(count), color: COLORS.orange }
  },

  'downloads-day': async (pkgData: globalThis.Packument) => {
    const count = await fetchDownloads(pkgData.name, 'last-day')
    return { label: 'downloads/day', value: formatNumber(count), color: COLORS.orange }
  },

  'downloads-week': async (pkgData: globalThis.Packument) => {
    const count = await fetchDownloads(pkgData.name, 'last-week')
    return { label: 'downloads/wk', value: formatNumber(count), color: COLORS.orange }
  },

  'downloads-month': async (pkgData: globalThis.Packument) => {
    const count = await fetchDownloads(pkgData.name, 'last-month')
    return { label: 'downloads/mo', value: formatNumber(count), color: COLORS.orange }
  },

  'downloads-year': async (pkgData: globalThis.Packument) => {
    const count = await fetchDownloads(pkgData.name, 'last-year')
    return { label: 'downloads/yr', value: formatNumber(count), color: COLORS.orange }
  },

  'vulnerabilities': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const count = latest ? await fetchVulnerabilities(pkgData.name, latest) : 0
    const isSafe = count === 0
    const color = isSafe ? COLORS.green : COLORS.red
    return { label: 'vulns', value: String(count), color }
  },

  'dependencies': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const versionData = latest ? pkgData.versions?.[latest] : undefined
    const count = Object.keys(versionData?.dependencies ?? {}).length
    return { label: 'dependencies', value: String(count), color: COLORS.cyan }
  },

  'created': async (pkgData: globalThis.Packument) => {
    const dateStr = pkgData.time?.created ?? pkgData.time?.modified
    return { label: 'created', value: formatDate(dateStr), color: COLORS.slate }
  },

  'updated': async (pkgData: globalThis.Packument) => {
    const dateStr = pkgData.time?.modified ?? pkgData.time?.created ?? new Date().toISOString()
    return { label: 'updated', value: formatDate(dateStr), color: COLORS.slate }
  },

  'engines': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const nodeVersion = (latest && pkgData.versions?.[latest]?.engines?.node) ?? '*'
    return { label: 'node', value: nodeVersion, color: COLORS.yellow }
  },

  'types': async (pkgData: globalThis.Packument, requestedVersion?: string) => {
    const targetVersion = requestedVersion ?? getLatestVersion(pkgData)
    const versionData = targetVersion ? pkgData.versions?.[targetVersion] : undefined

    if (versionData && hasBuiltInTypes(versionData)) {
      return { label: 'types', value: 'included', color: COLORS.blue }
    }

    const { pkg, typesPackage, files } = await fetchPackageWithTypesAndFiles(
      pkgData.name,
      targetVersion,
    )

    const typesStatus = detectTypesStatus(pkg, typesPackage, files)

    let value: string
    let color: string

    switch (typesStatus.kind) {
      case 'included':
        value = 'included'
        color = COLORS.blue
        break

      case '@types':
        value = '@types'
        color = COLORS.purple
        if (typesStatus.deprecated) {
          value += ' (deprecated)'
          color = COLORS.red
        }
        break

      case 'none':
      default:
        value = 'missing'
        color = COLORS.slate
        break
    }

    return { label: 'types', value, color }
  },

  'maintainers': async (pkgData: globalThis.Packument) => {
    const count = pkgData.maintainers?.length ?? 0
    return { label: 'maintainers', value: String(count), color: COLORS.cyan }
  },

  'deprecated': async (pkgData: globalThis.Packument) => {
    const latest = getLatestVersion(pkgData)
    const isDeprecated = !!(latest && pkgData.versions?.[latest]?.deprecated)
    return {
      label: 'status',
      value: isDeprecated ? 'deprecated' : 'active',
      color: isDeprecated ? COLORS.red : COLORS.green,
    }
  },

  'likes': async (pkgData: globalThis.Packument) => {
    const likesUtil = new PackageLikesUtils()
    const { totalLikes } = await likesUtil.getLikes(pkgData.name)

    return { label: 'likes', value: String(totalLikes ?? 0), color: COLORS.red }
  },
}

const BadgeTypeSchema = v.picklist(Object.keys(badgeStrategies) as [string, ...string[]])
const BadgeStyleSchema = v.fallback(v.picklist(['default', 'shieldsio']), 'default')

function getBadgeQuery(event: H3Event) {
  const query = getQuery(event)
  const result = v.safeParse(QUERY_SCHEMA, query)
  const options = result.success ? result.output : {}
  return {
    style: v.parse(BadgeStyleSchema, query.style),
    showName: !options.label && options.name === 'true',
    label: options.label || undefined,
    value: options.value || undefined,
    color: options.color,
    labelColor: options.labelColor,
  }
}

export default defineCachedEventHandler(
  async event => {
    const query = getBadgeQuery(event)
    const typeParam = getRouterParam(event, 'type')
    const pkgParamSegments = getRouterParam(event, 'pkg')?.split('/') ?? []

    if (pkgParamSegments.length === 0) {
      // TODO: throwing 404 rather than 400 as it's cacheable
      throw createError({ statusCode: 404, message: 'Package name is required.' })
    }

    const { rawPackageName, rawVersion } = parsePackageParams(pkgParamSegments)

    try {
      const { packageName, version: requestedVersion } = v.parse(PackageRouteParamsSchema, {
        packageName: rawPackageName,
        version: rawVersion,
      })

      const badgeTypeResult = v.safeParse(BadgeTypeSchema, typeParam)
      const strategyKey = badgeTypeResult.success ? badgeTypeResult.output : 'version'
      const strategy = badgeStrategies[strategyKey as keyof typeof badgeStrategies]

      assertValidPackageName(packageName)

      const pkgData = await fetchNpmPackage(packageName)
      const strategyResult = await strategy(pkgData, requestedVersion)

      const finalLabel = query.label ?? (query.showName ? packageName : strategyResult.label)
      const finalValue = query.value ?? strategyResult.value

      const rawColor = query.color ?? strategyResult.color
      const finalColor = rawColor?.startsWith('#') ? rawColor : `#${rawColor}`

      const defaultLabelColor = query.style === 'shieldsio' ? '#555' : '#0a0a0a'
      const rawLabelColor = query.labelColor ?? defaultLabelColor
      const finalLabelColor = rawLabelColor.startsWith('#') ? rawLabelColor : `#${rawLabelColor}`

      const labelTextColor = getContrastTextColor(finalLabelColor)
      const valueTextColor = getContrastTextColor(finalColor)

      const renderFn = query.style === 'shieldsio' ? renderShieldsBadgeSvg : renderDefaultBadgeSvg
      const svg = renderFn({
        finalColor,
        finalLabel,
        finalLabelColor,
        finalValue,
        labelTextColor,
        valueTextColor,
      })

      setHeader(event, 'Content-Type', 'image/svg+xml')
      setHeader(
        event,
        'Cache-Control',
        `public, max-age=${CACHE_MAX_AGE_ONE_HOUR}, s-maxage=${CACHE_MAX_AGE_ONE_HOUR}`,
      )

      return svg
    } catch (error: unknown) {
      handleApiError(error, {
        statusCode: 502,
        message: ERROR_NPM_FETCH_FAILED,
      })
    }
  },
  {
    maxAge: CACHE_MAX_AGE_ONE_HOUR,
    swr: true,
    getKey: event => {
      const type = getRouterParam(event, 'type') ?? 'version'
      const pkg = getRouterParam(event, 'pkg') ?? ''
      const query = getBadgeQuery(event)
      return hash(['badge', type, pkg, query])
    },
  },
)
