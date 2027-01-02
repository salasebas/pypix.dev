<script setup lang="ts">
import { wheelCoverage } from '~/utils/wheel-coverage'

const props = defineProps<{ name: string; version: string; requiresPython?: string }>()
const { t, n } = useI18n()
const {
  data: files,
  status,
  execute,
} = useLazyFetch(
  () =>
    `/api/pypi/distributions/${encodeURIComponent(props.name)}/v/${encodeURIComponent(props.version)}`,
  { server: false, retry: 0 },
)
const coverage = computed(() => files.value && wheelCoverage(files.value))
const counts = computed(() => {
  if (!coverage.value) return []
  const { wheels, sources, others } = coverage.value.published
  return [
    t('pypi_wheels.wheels', { count: n(wheels) }, wheels),
    t('pypi_wheels.sources', { count: n(sources) }, sources),
    ...(others ? [t('pypi_wheels.others', { count: n(others) }, others)] : []),
  ]
})
</script>

<template>
  <section id="wheels" class="border-t border-border text-sm tabular-nums min-w-0">
    <h2 class="py-3 text-base font-semibold tracking-tight [overflow-wrap:anywhere]">
      {{ t('pypi_wheels.title', { name, version }) }}
    </h2>
    <div v-if="status === 'error'" role="status" class="flex flex-wrap items-center gap-2">
      {{ t('pypi_distributions.failed') }}
      <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="execute()">{{
        t('common.retry')
      }}</ButtonBase>
    </div>
    <p v-else-if="!coverage" role="status" class="text-fg-muted">{{ t('common.loading') }}</p>
    <p v-else-if="!files?.length">{{ t('pypi_distributions.empty') }}</p>
    <template v-else>
      <ul class="flex flex-wrap gap-x-4 gap-y-1">
        <li v-for="count in counts" :key="count" class="font-medium">{{ count }}</li>
        <li v-if="requiresPython" class="text-fg-muted">
          {{ t('pypi_wheels.requires', { range: requiresPython }) }}
        </li>
      </ul>
      <p class="py-1 text-xs text-fg-muted text-pretty">{{ t('pypi_wheels.note') }}</p>
      <p v-if="!coverage.published.wheels" class="py-2">
        {{ coverage.published.sources ? t('pypi_wheels.source_only') : t('pypi_wheels.no_wheels') }}
      </p>
      <div
        v-else
        role="region"
        tabindex="0"
        :aria-label="t('pypi_wheels.caption')"
        class="overflow-x-auto mt-2"
      >
        <table>
          <caption class="sr-only">
            {{ t('pypi_wheels.caption') }}
          </caption>
          <thead class="text-xs text-fg-muted">
            <tr>
              <th scope="col" class="text-start">{{ t('pypi_wheels.platform') }}</th>
              <th v-for="python in coverage.pythons" :key="python" scope="col" translate="no">
                {{ python }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in coverage.platforms" :key="row.platform">
              <th
                scope="row"
                class="text-start"
                :translate="row.platform === 'any' ? undefined : 'no'"
              >
                {{ row.platform === 'any' ? t('pypi_wheels.any') : row.platform }}
              </th>
              <td v-for="(count, i) in row.wheels" :key="coverage.pythons[i]">
                <span v-if="count" class="available">{{ n(count) }}</span>
                <template v-else>
                  <span aria-hidden="true" class="text-fg-subtle">—</span>
                  <span class="sr-only">{{ t('pypi_wheels.none') }}</span>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
th,
td {
  padding: 0.5rem 0.75rem;
  border-block-end: 1px solid var(--border-subtle);
  font-weight: 500;
  text-align: center;
  white-space: nowrap;
}

th:first-child {
  position: sticky;
  inset-inline-start: 0;
  background: var(--bg);
  padding-inline-start: 0;
  text-align: start;
}

.available {
  display: inline-block;
  min-inline-size: 1.75rem;
  border-radius: 0.25rem;
  background: color-mix(in oklab, var(--accent) 18%, var(--bg));
  color: var(--fg);
}
</style>
