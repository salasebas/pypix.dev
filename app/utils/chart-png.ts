export interface BarChartImage {
  title: string
  subtitle: string
  unit: string
  source: string
  missingLabel: string
  bars: { label: string; value: number | null }[]
  formatValue: (value: number) => string
}

const WIDTH = 1200
const HEIGHT = 675
const SCALE = 2
const MARGIN = 48
const PLOT = { left: 128, right: WIDTH - MARGIN, top: 184, bottom: HEIGHT - 120 }

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (context.measureText(text).width <= maxWidth) return text
  const characters = Array.from(text)
  while (characters.length && context.measureText(`${characters.join('')}…`).width > maxWidth) {
    characters.pop()
  }
  return `${characters.join('')}…`
}

export async function renderBarChartPng(chart: BarChartImage): Promise<Blob> {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * SCALE
  canvas.height = HEIGHT * SCALE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable')

  const theme = getComputedStyle(document.documentElement)
  const color = (name: string) => theme.getPropertyValue(name).trim()
  const family = getComputedStyle(document.body).fontFamily
  const write = (
    text: string,
    {
      x,
      y,
      size = 20,
      weight = 400,
      fill = '--fg-muted',
      align = 'left',
    }: {
      x: number
      y: number
      size?: number
      weight?: number
      fill?: string
      align?: CanvasTextAlign
    },
    maxWidth = WIDTH - 2 * MARGIN,
  ) => {
    context.font = `${weight} ${size}px ${family}`
    context.fillStyle = color(fill)
    context.textAlign = align
    context.fillText(fitText(context, text, maxWidth), x, y)
  }

  context.scale(SCALE, SCALE)
  context.direction = 'ltr'
  context.fillStyle = color('--bg')
  context.fillRect(0, 0, WIDTH, HEIGHT)

  write(chart.title, { x: MARGIN, y: 72, size: 34, weight: 600, fill: '--fg' })
  write(chart.subtitle, { x: MARGIN, y: 110, size: 22 })
  write(chart.unit, { x: MARGIN, y: 154, size: 18 })

  const peak = Math.max(0, ...chart.bars.map(bar => bar.value ?? 0))
  const plotHeight = PLOT.bottom - PLOT.top
  context.lineWidth = 1
  context.strokeStyle = color('--border')
  for (const ratio of peak ? [0, 0.5, 1] : [0]) {
    const y = PLOT.bottom - ratio * plotHeight
    context.beginPath()
    context.moveTo(PLOT.left, y)
    context.lineTo(PLOT.right, y)
    context.stroke()
    write(
      chart.formatValue(peak * ratio),
      { x: PLOT.left - 12, y: y + 6, size: 18, align: 'right' },
      PLOT.left - 24,
    )
  }

  const step = (PLOT.right - PLOT.left) / chart.bars.length
  const gap = Math.min(4, step * 0.15)
  chart.bars.forEach(({ value }, index) => {
    const height = value === null ? 8 : Math.max(2, peak ? (value / peak) * plotHeight : 0)
    context.fillStyle = color(value === null ? '--fg-muted' : '--accent')
    context.fillRect(
      PLOT.left + index * step + gap / 2,
      PLOT.bottom - height,
      Math.max(1, step - gap),
      height,
    )
  })

  const last = chart.bars.length - 1
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map(ratio => Math.round(ratio * last)))]
  for (const index of ticks) {
    const bar = chart.bars[index]
    if (!bar) continue
    const edge = ticks.length > 1
    write(
      bar.label,
      {
        x:
          edge && index === 0
            ? PLOT.left
            : edge && index === last
              ? PLOT.right
              : PLOT.left + (index + 0.5) * step,
        y: PLOT.bottom + 30,
        size: 18,
        align: edge && index === 0 ? 'left' : edge && index === last ? 'right' : 'center',
      },
      200,
    )
  }

  write(chart.source, { x: MARGIN, y: HEIGHT - 36, size: 18 }, 700)
  if (chart.bars.some(bar => bar.value === null)) {
    context.font = `400 18px ${family}`
    const label = fitText(context, chart.missingLabel, 300)
    const width = context.measureText(label).width
    context.fillStyle = color('--fg-muted')
    context.fillRect(PLOT.right - width - 28, HEIGHT - 44, 16, 8)
    write(label, { x: PLOT.right, y: HEIGHT - 36, size: 18, align: 'right' })
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not encode the chart'))),
      'image/png',
    )
  })
}
