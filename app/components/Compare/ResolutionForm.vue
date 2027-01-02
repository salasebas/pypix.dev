<script setup lang="ts">
import { PLATFORMS, PYTHON_VERSIONS } from '#shared/pypi/environment'
import type { ResolutionEnvironment } from '#shared/types/dependency-resolution'
import type { PackageComparisonData } from '~/composables/usePackageComparison'

const props = defineProps<{
  releases: PackageComparisonData[]
  availableExtras: string[]
  isResolving: boolean
}>()
const emit = defineEmits<{ calculate: [] }>()
const environment = defineModel<ResolutionEnvironment>({ required: true })

const pythonItems = PYTHON_VERSIONS.map(value => ({ label: value, value }))
const platformItems = Object.entries(PLATFORMS).map(([value, { label }]) => ({ label, value }))
const today = new Date().toISOString().slice(0, 10)

const extras = computed(() =>
  [...new Set([...props.availableExtras, ...environment.value.extras])].sort(),
)
const extrasOpen = shallowRef(environment.value.extras.length > 0)
watch(
  () => environment.value.extras.length > 0,
  hasSelection => {
    if (hasSelection) extrasOpen.value = true
  },
)
const isCurrent = computed(() =>
  props.releases.every(({ resolution }) =>
    ['resolved', 'unsatisfiable'].includes(resolution?.status ?? ''),
  ),
)
const failures = computed(() =>
  props.releases.flatMap(({ package: { name, version }, resolution }) => {
    const release = `${name}@${version}`
    if (resolution?.status === 'unsatisfiable')
      return $t('compare.resolution.no_solution_detail', { release, package: resolution.conflict })
    if (resolution?.status === 'incomplete')
      return $t('compare.resolution.incomplete_detail', { release })
    return []
  }),
)

function update(change: Partial<ResolutionEnvironment>) {
  environment.value = { ...environment.value, ...change }
}

function toggleExtra(extra: string) {
  const selected = environment.value.extras
  update({
    extras: selected.includes(extra)
      ? selected.filter(item => item !== extra)
      : [...selected, extra].sort(),
  })
}

function submit() {
  if (!props.isResolving && !isCurrent.value) emit('calculate')
}
</script>

<template>
  <form
    class="p-4 space-y-3 border border-border rounded-lg bg-bg-subtle"
    :aria-label="$t('compare.resolution.title')"
    @submit.prevent="submit"
  >
    <div class="flex flex-wrap items-end gap-3">
      <SelectField
        id="resolution-python"
        :label="$t('compare.resolution.python')"
        :items="pythonItems"
        :model-value="environment.python"
        @update:model-value="update({ python: $event as ResolutionEnvironment['python'] })"
      />
      <SelectField
        id="resolution-platform"
        :label="$t('compare.resolution.platform')"
        :items="platformItems"
        :model-value="environment.platform"
        @update:model-value="update({ platform: $event as ResolutionEnvironment['platform'] })"
      />
      <div>
        <label
          for="resolution-date"
          class="block mb-1 font-mono text-xs text-fg-subtle tracking-wide uppercase"
          >{{ $t('compare.resolution.date') }}</label
        >
        <input
          id="resolution-date"
          type="date"
          required
          :max="today"
          :value="environment.date"
          :title="$t('compare.resolution.date_hint')"
          class="h-10 px-3 font-mono text-sm text-fg bg-bg-subtle border border-border rounded-lg hover:border-fg-subtle focus-visible:(outline-2 outline-accent/70 outline-offset-2)"
          @change="update({ date: ($event.target as HTMLInputElement).value })"
        />
      </div>
      <ButtonBase
        type="submit"
        variant="primary"
        class="h-10 aria-disabled:opacity-40"
        :aria-disabled="isResolving || isCurrent"
        :classicon="isResolving ? 'i-svg-spinners:ring-resize' : undefined"
      >
        {{ $t('compare.resolution.calculate') }}
      </ButtonBase>
    </div>

    <Disclosure
      v-if="extras.length"
      v-model:open="extrasOpen"
      :title="
        environment.extras.length
          ? $t('compare.resolution.extras_selected', { count: environment.extras.length })
          : $t('compare.resolution.extras')
      "
    >
      <fieldset class="flex flex-wrap gap-x-4 max-h-40 overflow-y-auto py-1">
        <legend class="sr-only">{{ $t('compare.resolution.extras') }}</legend>
        <label
          v-for="extra in extras"
          :key="extra"
          class="inline-flex items-center gap-2 min-h-8 font-mono text-sm cursor-pointer"
        >
          <input
            type="checkbox"
            class="size-4 accent-accent"
            :checked="environment.extras.includes(extra)"
            @change="toggleExtra(extra)"
          />
          {{ extra }}
        </label>
      </fieldset>
    </Disclosure>

    <p class="text-xs text-fg-muted">{{ $t('compare.resolution.scope') }}</p>
    <div role="status" class="text-sm [overflow-wrap:anywhere]">
      <p v-if="isResolving" class="sr-only">{{ $t('compare.resolution.calculating') }}</p>
      <template v-else>
        <p v-if="isCurrent" class="sr-only">{{ $t('compare.resolution.calculated') }}</p>
        <p v-for="failure in failures" :key="failure">{{ failure }}</p>
      </template>
    </div>
  </form>
</template>
