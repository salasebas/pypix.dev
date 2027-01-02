import type { VueUiScatterDatasetItem } from 'vue-data-ui'
import { applyEllipsis } from '~/utils/charts'
import { getFrameworkColor, isListedFramework } from '~/utils/frameworks'

const MILLISECONDS_IN_A_DAY = 1000 * 60 * 60 * 24

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function toFreshnessScore(value: unknown, maximumAgeInDays = 365): number | null {
  if (!value) {
    return null
  }

  const date = value instanceof Date ? value : new Date(String(value))

  if (Number.isNaN(date.getTime())) {
    return null
  }

  const ageInMilliseconds = Date.now() - date.getTime()
  const ageInDays = ageInMilliseconds / MILLISECONDS_IN_A_DAY
  const normalizedFreshness = 1 - ageInDays / maximumAgeInDays

  if (normalizedFreshness < 0) {
    return 0
  }

  if (normalizedFreshness > 1) {
    return 100
  }

  return normalizedFreshness * 100
}

function getNumericFacetValue(
  packageData: PackageComparisonData,
  facet: ComparisonFacet,
): number | null {
  switch (facet) {
    case 'downloads':
      return isFiniteNumber(packageData.downloads) ? packageData.downloads : null

    case 'totalLikes':
      return isFiniteNumber(packageData.totalLikes) ? packageData.totalLikes : null

    case 'packageSize':
      return isFiniteNumber(packageData.packageSize) ? packageData.packageSize : null

    case 'installSize':
      return isFiniteNumber(packageData.installSize?.totalSize)
        ? packageData.installSize.totalSize
        : null

    case 'dependencies':
      return isFiniteNumber(packageData.directDeps) ? packageData.directDeps : null

    case 'totalDependencies':
      return isFiniteNumber(packageData.installSize?.dependencyCount)
        ? packageData.installSize.dependencyCount
        : null

    case 'vulnerabilities':
      return isFiniteNumber(packageData.vulnerabilities?.count)
        ? packageData.vulnerabilities.count
        : null

    case 'types':
      return packageData.analysis?.types?.kind ? 1 : 0

    case 'lastUpdated':
      return toFreshnessScore(packageData.metadata?.lastUpdated)

    case 'githubStars':
      return isFiniteNumber(packageData.metadata?.github?.stars)
        ? packageData.metadata.github.stars
        : null

    case 'githubIssues':
      return isFiniteNumber(packageData.metadata?.github?.issues)
        ? packageData.metadata.github.issues
        : null

    default:
      return null
  }
}

export function buildCompareScatterChartDataset(
  packagesData: ReadonlyArray<PackageComparisonData | null>,
  packages: string[],
  xFacet: ComparisonFacet,
  yFacet: ComparisonFacet,
): VueUiScatterDatasetItem[] {
  return packagesData.reduce<VueUiScatterDatasetItem[]>((acc, packageData, index) => {
    if (!packageData) {
      return acc
    }

    const x = getNumericFacetValue(packageData, xFacet)
    const y = getNumericFacetValue(packageData, yFacet)

    if (x === null || y === null) {
      return acc
    }

    const packageName = packageData.package?.name || packages[index] || `package-${index + 1}`
    const version = packageData.package?.version
    const suffix = version ? `@${version}` : ''
    const name = applyEllipsis(packageName, 14) + suffix
    const fullName = packageName + suffix

    acc.push({
      name,
      fullName,
      color: isListedFramework(packageName) ? getFrameworkColor(packageName) : undefined,
      values: [{ x, y, name, fullName }],
    })

    return acc
  }, [])
}

const MONOSPACE_WIDTH_RATIO = 0.62

/** Places a centered label near each point, moving it until it fits and covers no other label or marker. */
export function placeScatterLabels(
  points: { id: string; x: number; y: number; text: string }[],
  {
    fontSize,
    left,
    right,
    radius,
  }: { fontSize: number; left: number; right: number; radius: number },
) {
  const offset = radius * 2
  const placed: { id: string; x: number; y: number; text: string; halfWidth: number }[] = []
  const lineHeight = fontSize * 1.2
  const descent = fontSize * 0.2
  const characterWidth = fontSize * MONOSPACE_WIDTH_RATIO
  const maxCharacters = Math.floor((right - left) / characterWidth)

  for (const { id, x: pointX, y: pointY, text: fullText } of points) {
    const text =
      fullText.length > maxCharacters ? `${fullText.slice(0, maxCharacters - 1)}…` : fullText
    const halfWidth = (text.length * characterWidth) / 2
    const x = Math.max(left + halfWidth, Math.min(pointX, right - halfWidth))
    const isFree = (y: number) =>
      placed.every(
        label =>
          Math.abs(label.y - y) >= lineHeight ||
          Math.abs(label.x - x) >= label.halfWidth + halfWidth,
      ) &&
      points.every(
        marker =>
          Math.abs(marker.x - x) >= halfWidth + radius ||
          y + descent <= marker.y - radius ||
          y - fontSize >= marker.y + radius,
      )

    let y = pointY - offset
    while (y >= fontSize && !isFree(y)) y -= 1
    if (y < fontSize) {
      y = pointY + offset + fontSize
      while (!isFree(y)) y += 1
    }
    placed.push({ id, x, y, text, halfWidth })
  }

  return placed.map(({ id, x, y, text }) => ({ id, x, y, text }))
}
