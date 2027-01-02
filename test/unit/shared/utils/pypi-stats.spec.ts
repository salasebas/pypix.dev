import type { PypiStats } from '#shared/types/pypi-stats'
import { describe, expect, it } from 'vitest'
import { downloadTrends } from '#shared/utils/pypi-stats'

describe('downloadTrends', () => {
  const now = Date.parse('2026-12-30T00:15:00Z')

  it('keeps the two recorded httpx overall counts separate and never substitutes a mirror total', () => {
    const history = {
      series: 'overall',
      refreshedAt: now,
      stale: false,
      data: [
        { category: 'with_mirrors', date: '2026-12-28', downloads: 35762174 },
        { category: 'with_mirrors', date: '2026-12-29', downloads: 36375987 },
        { category: 'without_mirrors', date: '2026-12-29', downloads: 35712121 },
      ],
    } satisfies PypiStats
    const options = { history, days: 7, now } as const
    expect(downloadTrends(options)).toMatchObject([{ total: 35712121, reported: 1 }])
    expect(downloadTrends({ ...options, includeMirrors: true })).toMatchObject([
      { total: 72138161, reported: 2 },
    ])
    expect(
      downloadTrends({ ...options, history: { ...history, data: history.data.slice(0, 2) } }),
    ).toEqual([])
  })

  it('uses complete UTC days, leaving holes around a genuine zero and preserving unknown systems', () => {
    const rows = downloadTrends({
      now,
      days: 7,
      history: {
        series: 'system',
        refreshedAt: now - 86_400_000,
        stale: true,
        data: [
          { category: 'Linux', date: '2026-12-28', downloads: 0 },
          { category: 'Linux', date: '2026-12-22', downloads: 12 },
          { category: 'Linux', date: '2026-12-30', downloads: 24 },
          { category: 'null', date: '2026-12-23', downloads: 31 },
        ],
      },
    })
    expect(rows).toMatchObject([
      { category: 'null', total: 31, reported: 1 },
      { category: 'Linux', total: 0, reported: 1 },
    ])
    expect(rows[1]?.daily).toEqual([
      { date: '2026-12-23', downloads: null, incomplete: false },
      { date: '2026-12-24', downloads: null, incomplete: false },
      { date: '2026-12-25', downloads: null, incomplete: false },
      { date: '2026-12-26', downloads: null, incomplete: false },
      { date: '2026-12-27', downloads: null, incomplete: false },
      { date: '2026-12-28', downloads: 0, incomplete: false },
      { date: '2026-12-29', downloads: null, incomplete: true },
    ])
  })

  it('marks days the source had not finished counting, without hiding a reported last day', () => {
    const incompleteDays = (refreshedAt: string, reported: string[]) =>
      downloadTrends({
        now,
        days: 7,
        history: {
          series: 'system',
          refreshedAt: Date.parse(refreshedAt),
          stale: false,
          data: reported.map(date => ({ category: 'Linux', date, downloads: 5 })),
        },
      })[0]?.daily.flatMap(day => (day.incomplete ? [[day.date, day.downloads]] : []))

    expect(incompleteDays('2026-12-30T00:10:00Z', ['2026-12-27', '2026-12-28'])).toEqual([
      ['2026-12-29', null],
    ])
    expect(incompleteDays('2026-12-30T00:10:00Z', ['2026-12-29'])).toEqual([])
    expect(incompleteDays('2026-12-28T09:00:00Z', ['2026-12-27', '2026-12-28'])).toEqual([
      ['2026-12-28', 5],
      ['2026-12-29', null],
    ])
  })

  it('counts an absent release as zero only on reported days and lists the remainder last', () => {
    const rows = downloadTrends({
      now,
      days: 7,
      history: {
        series: 'version',
        refreshedAt: now,
        stale: false,
        data: [
          { category: '0.27.2', date: '2026-12-20', downloads: 8 },
          { category: '0.28.1', date: '2026-12-27', downloads: 5 },
          { category: 'other', date: '2026-12-27', downloads: 90 },
          { category: '0.28.1', date: '2026-12-29', downloads: 3 },
          { category: '0.29.0', date: '2026-12-29', downloads: 20 },
        ],
      },
    })
    expect(rows.map(row => row.category)).toEqual(['0.29.0', '0.28.1', '0.27.2', 'other'])
    expect(rows[2]).toMatchObject({ total: 0, reported: 2 })
    expect(rows[0]).toMatchObject({ total: 20, reported: 2 })
    expect(rows[0]?.daily.slice(-3)).toEqual([
      { date: '2026-12-27', downloads: 0, incomplete: false },
      { date: '2026-12-28', downloads: null, incomplete: false },
      { date: '2026-12-29', downloads: 20, incomplete: false },
    ])
  })
})
