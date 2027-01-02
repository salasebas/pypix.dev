import { escapeHtml } from '#server/utils/html'
import type { DownloadTrend, StatsPeriod } from '#shared/utils/pypi-stats'

const WIDTH = 480
const HEIGHT = 200
const INSET = 16
const PLOT = { top: 76, height: 72, width: WIDTH - INSET * 2 }
const MAX_NAME_LENGTH = 48

const themes = {
  light: { bg: '#ffffff', fg: '#171717', muted: '#57606a', border: '#d0d7de', accent: '#1f5a96' },
  dark: { bg: '#0d1117', fg: '#f0f6fc', muted: '#9ea7b3', border: '#30363d', accent: '#ffd353' },
}

const count = new Intl.NumberFormat('en-US')
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const formatDate = (date: string) => dateFormat.format(new Date(date))
const plural = (value: number, unit: string) =>
  `${count.format(value)} ${unit}${value === 1 ? '' : 's'}`

export function renderPypiStatsChart({
  project,
  days,
  theme,
  content,
}: {
  project: string
  days: StatsPeriod
  theme: keyof typeof themes
  /** A daily trend, or the reason there is none. */
  content: DownloadTrend | string
}) {
  const colors = themes[theme]
  const title = `Downloads of ${project} in the last ${days} days`
  const name =
    project.length > MAX_NAME_LENGTH ? `${project.slice(0, MAX_NAME_LENGTH - 1)}…` : project
  const { description, body } =
    typeof content === 'string' ? renderMessage(content, colors) : renderTrend(content, colors)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title desc" font-family="system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" fill="${colors.muted}">
<title id="title">${escapeHtml(title)}</title>
<desc id="desc">${escapeHtml(description)}</desc>
<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="6" fill="${colors.bg}" stroke="${colors.border}"/>
<text x="${INSET}" y="28" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="15" font-weight="600" fill="${colors.fg}">${escapeHtml(name)}</text>
${body}
</svg>`
}

type Colors = (typeof themes)[keyof typeof themes]

function renderMessage(message: string, colors: Colors) {
  return {
    description: message,
    body: `<text x="${WIDTH / 2}" y="112" text-anchor="middle" font-size="14" fill="${colors.fg}">${escapeHtml(message)}</text>`,
  }
}

function renderTrend({ daily, total, reported }: DownloadTrend, colors: Colors) {
  const days = daily.length
  const peak = Math.max(...daily.map(day => day.downloads ?? 0))
  const missing = days - reported
  const start = formatDate(daily[0]!.date)
  const end = formatDate(daily.at(-1)!.date)
  const bottom = PLOT.top + PLOT.height
  const step = PLOT.width / days
  const width = (step * 0.84).toFixed(2)
  const gaps: string[] = []
  const bars: string[] = []
  for (const [index, { downloads }] of daily.entries()) {
    const x = (INSET + index * step + step * 0.08).toFixed(2)
    if (downloads === null) {
      gaps.push(`<rect x="${x}" y="${PLOT.top}" width="${width}" height="${PLOT.height}"/>`)
      continue
    }
    const height = downloads ? Math.max(2, (downloads / peak) * PLOT.height) : 1
    const y = (bottom - height).toFixed(2)
    bars.push(`<rect x="${x}" y="${y}" width="${width}" height="${height.toFixed(2)}"/>`)
  }

  const coverage = missing ? ` No data for ${missing} of ${days} days.` : ''
  const right = WIDTH - INSET
  return {
    description: `${plural(total, 'download')} from ${start} to ${end} (UTC), excluding known mirrors. Daily peak: ${count.format(peak)}.${coverage} Source: PyPI Stats.`,
    body: `<text x="${INSET}" y="48" font-size="13">${plural(total, 'download')} in ${days} days</text>
<text x="${INSET}" y="69">Daily peak ${count.format(peak)}</text>
<g fill="${colors.muted}" fill-opacity="0.25">${gaps.join('')}</g>
<g fill="${colors.accent}">${bars.join('')}</g>
<path d="M${INSET} ${bottom + 0.5}H${right}" stroke="${colors.border}"/>
<text x="${INSET}" y="165">${start}</text>
<text x="${WIDTH / 2}" y="165" text-anchor="middle">UTC</text>
<text x="${right}" y="165" text-anchor="end">${end}</text>
<text x="${INSET}" y="186">PyPI Stats, without mirrors</text>
${missing ? `<text x="${right}" y="186" text-anchor="end">Shaded: no data (${missing} of ${days} days)</text>` : ''}`,
  }
}
