export type PypiStats = { refreshedAt: number; stale: boolean } & (
  | { series: 'recent'; data: { last_day: number; last_week: number; last_month: number } }
  | {
      series: 'overall' | 'version' | 'python_major' | 'python_minor' | 'system'
      data: { date: string; category: string; downloads: number }[]
    }
)

export type PypiStatsSeries = PypiStats['series']
