<script setup lang="ts">
import type { ChartZoom } from '~/composables/useChartZoom'
import { downloadFile } from '~/utils/download'

const props = defineProps<{
  zoom: ChartZoom
  filename: string
  /** Runs only when the image is copied or downloaded. Omit it while there is no data. */
  renderImage?: () => Promise<Blob>
}>()

const { t } = useI18n()
const frame = useTemplateRef('frame')
const { isSupported, isFullscreen, toggle } = useFullscreen(frame)
const isMounted = useMounted()
const status = shallowRef('')
const busy = shallowRef(false)
const { start: clearStatusLater } = useTimeoutFn(
  () => {
    status.value = ''
  },
  4000,
  { immediate: false },
)

async function exportImage(send: (image: Promise<Blob>, filename: string) => Promise<string>) {
  if (!props.renderImage || busy.value) return
  busy.value = true
  status.value = ''
  try {
    status.value = await send(props.renderImage(), props.filename)
  } catch {
    status.value = t('chart_tools.failed')
  } finally {
    busy.value = false
    clearStatusLater()
  }
}

async function copy(image: Promise<Blob>, filename: string) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
    return t('chart_tools.copied')
  } catch {
    downloadFile(await image, filename)
    return t('chart_tools.copy_fallback')
  }
}

async function download(image: Promise<Blob>, filename: string) {
  downloadFile(await image, filename)
  return t('chart_tools.downloaded')
}

const tools = computed(() => {
  const ready = !!props.renderImage
  return [
    {
      id: 'in',
      label: t('chart_tools.zoom_in'),
      icon: 'i-lucide:zoom-in',
      enabled: ready && props.zoom.canZoomIn,
      run: props.zoom.zoomIn,
    },
    {
      id: 'out',
      label: t('chart_tools.zoom_out'),
      icon: 'i-lucide:zoom-out',
      enabled: ready && props.zoom.isZoomed,
      run: props.zoom.zoomOut,
    },
    {
      id: 'reset',
      label: t('chart_tools.reset'),
      icon: 'i-lucide:undo-2',
      enabled: ready && props.zoom.isZoomed,
      run: props.zoom.reset,
    },
    {
      id: 'copy',
      label: t('chart_tools.copy'),
      icon: 'i-lucide:copy',
      enabled: ready && !busy.value,
      run: () => exportImage(copy),
    },
    {
      id: 'download',
      label: t('chart_tools.download'),
      icon: 'i-lucide:download',
      enabled: ready && !busy.value,
      run: () => exportImage(download),
    },
    ...(!isMounted.value || isSupported.value
      ? [
          {
            id: 'fullscreen',
            label: isFullscreen.value
              ? t('chart_tools.exit_fullscreen')
              : t('chart_tools.fullscreen'),
            icon: isFullscreen.value ? 'i-lucide:minimize' : 'i-lucide:maximize',
            enabled: ready,
            run: toggle,
          },
        ]
      : []),
  ]
})
</script>

<template>
  <div ref="frame" class="frame flex flex-col gap-3">
    <slot name="heading" />
    <div class="plot"><slot /></div>
    <slot name="note" />
    <div class="footer flex items-center justify-between gap-2">
      <p role="status" class="text-xs text-fg-muted min-w-0">{{ status }}</p>
      <div role="group" :aria-label="t('chart_tools.label')" class="tools flex shrink-0">
        <button
          v-for="tool in tools"
          :key="tool.id"
          type="button"
          :aria-label="tool.label"
          :title="tool.label"
          :aria-disabled="!tool.enabled"
          @click="tool.enabled && tool.run()"
        >
          <span class="w-4 h-4" :class="tool.icon" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plot {
  block-size: clamp(11rem, 36cqi, 12.625rem);
}

.plot > :slotted(*) {
  block-size: 100%;
}

.tools {
  min-block-size: 2rem;
}

button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 2rem;
  block-size: 2rem;
  border-radius: 0.25rem;
  color: var(--fg-muted);
  cursor: pointer;
  touch-action: manipulation;
}

button:active {
  background: var(--bg-muted);
}

button[aria-disabled='true'] {
  opacity: 0.4;
  cursor: not-allowed;
}

.frame:fullscreen {
  background: var(--bg);
  overflow-y: auto;
  padding: clamp(1rem, 4vmin, 3rem);
}

.frame:fullscreen .plot {
  flex: 1;
  min-block-size: 11rem;
}

@media (hover: hover) and (pointer: fine) {
  button[aria-disabled='false']:hover {
    color: var(--accent);
    background: var(--bg-subtle);
  }
}

@container (width < 35rem) {
  .footer {
    flex-direction: column-reverse;
    align-items: stretch;
    gap: 0;
  }

  .footer p {
    min-block-size: 1rem;
  }

  .tools {
    justify-content: flex-end;
  }
}

@media (pointer: coarse) {
  button {
    inline-size: 2.75rem;
    block-size: 2.75rem;
  }
}
</style>
