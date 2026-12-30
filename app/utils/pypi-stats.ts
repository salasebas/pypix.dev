import type { PypiStats } from '#shared/types/pypi-stats'

type History = Exclude<PypiStats, { series: 'recent' }>

export const statsPeriods = [7, 30, 90, 180] as const

export function downloadTrends({
  history,
  days,
  now,
  includeMirrors = false,
}: {
  history: History
  days: (typeof statsPeriods)[number]
  now: number
  includeMirrors?: boolean
}) {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(now - (days - i) * 86_400_000).toISOString().slice(0, 10),
  )
  const inRange = new Set(dates)
  const mirrorGroup = includeMirrors ? 'with_mirrors' : 'without_mirrors'
  const groups = new Map<string, Map<string, number>>()
  for (const { date, category, downloads } of history.data) {
    if (!inRange.has(date) || (history.series === 'overall' && category !== mirrorGroup)) continue
    const counts = groups.get(category) ?? new Map<string, number>()
    counts.set(date, downloads)
    groups.set(category, counts)
  }

  return Array.from(groups, ([category, counts]) => ({
    category,
    total: Array.from(counts.values()).reduce((sum, count) => sum + count, 0),
    reported: counts.size,
    peak: Math.max(...counts.values()),
    daily: dates.map(date => ({ date, downloads: counts.get(date) ?? null })),
  })).sort((a, b) => b.total - a.total)
}
