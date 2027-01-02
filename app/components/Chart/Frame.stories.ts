import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import PypiStatsChart from '../PypiStatsChart.vue'
import ChartFrame from './Frame.vue'

const meta = {
  component: ChartFrame,
  tags: ['autodocs'],
} satisfies Meta<typeof ChartFrame>

export default meta
type Story = StoryObj

const points = Array.from({ length: 30 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10)
  const downloads = index === 12 ? null : 1000 + ((index * 37) % 11) * 90
  return {
    date,
    label: date,
    count: String(downloads ?? 'Missing data'),
    downloads,
    incomplete: false,
  }
})

/** The view owns its data and labels. The frame owns zoom controls, full screen and image export. */
export const ZoomAndExport: Story = {
  render: () => ({
    components: { ChartFrame, PypiStatsChart },
    setup() {
      const zoom = useChartZoom(points.length)
      async function renderImage() {
        const visible = points.slice(zoom.visible.start, zoom.visible.end + 1)
        const { renderBarChartPng } = await import('~/utils/chart-png')
        return renderBarChartPng({
          title: 'Example downloads',
          subtitle: `${visible[0]?.date} – ${visible.at(-1)?.date}`,
          unit: 'Downloads per day',
          source: 'Source: sample data',
          missingLabel: 'Missing data',
          bars: visible.map(({ label, downloads }) => ({ label, value: downloads })),
          formatValue: String,
        })
      }
      return { points, zoom, renderImage }
    },
    template: `
      <ChartFrame :zoom="zoom" filename="example.png" :render-image="renderImage">
        <PypiStatsChart label="Example" :points="points" :zoom="zoom" />
      </ChartFrame>
    `,
  }),
}
