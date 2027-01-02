import type { PypiStats } from '#shared/types/pypi-stats'

type History = Exclude<PypiStats, { series: 'recent' }>

export const METADATA_COUNTING_END = '2026-08-24'
export const statsPeriods = [7, 30, 90, 180] as const
export type StatsPeriod = (typeof statsPeriods)[number]

export type DownloadTrend = ReturnType<typeof downloadTrends>[number]
export type DownloadPoint = DownloadTrend['daily'][number] & { label: string; count: string }

export function downloadTrends({
  history,
  days,
  now,
  includeMirrors = false,
}: {
  history: History
  days: StatsPeriod
  now: number
  includeMirrors?: boolean
}) {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(now - (days - i) * 86_400_000).toISOString().slice(0, 10),
  )
  const inRange = new Set(dates)
  const refreshDay = new Date(history.refreshedAt).toISOString().slice(0, 10)
  const lastFullDay = new Date(history.refreshedAt - 86_400_000).toISOString().slice(0, 10)
  const mirrorGroup = includeMirrors ? 'with_mirrors' : 'without_mirrors'
  const groups = new Map<string, Map<string, number>>()
  for (const { date, category, downloads } of history.data) {
    if (!inRange.has(date) || (history.series === 'overall' && category !== mirrorGroup)) continue
    const counts = groups.get(category) ?? new Map<string, number>()
    counts.set(date, downloads)
    groups.set(category, counts)
  }

  if (history.series === 'version') {
    const reported = new Set(Array.from(groups.values()).flatMap(counts => [...counts.keys()]))
    if (!reported.size) return []
    for (const category of new Set(history.data.map(row => row.category))) {
      const counts = groups.get(category) ?? new Map<string, number>()
      for (const date of reported) if (!counts.has(date)) counts.set(date, 0)
      groups.set(category, counts)
    }
  }
  const isRemainder = (category: string) => history.series === 'version' && category === 'other'

  return Array.from(groups, ([category, counts]) => ({
    category,
    total: Array.from(counts.values()).reduce((sum, count) => sum + count, 0),
    reported: counts.size,
    daily: dates.map(date => {
      const downloads = counts.get(date) ?? null
      const incomplete = date >= refreshDay || (downloads === null && date === lastFullDay)
      return { date, downloads, incomplete }
    }),
  })).sort(
    (a, b) =>
      Number(isRemainder(a.category)) - Number(isRemainder(b.category)) || b.total - a.total,
  )
}
