<script setup lang="ts">
const props = defineProps<{ name: string; version: string }>()
const { t } = useI18n()
const route = useRoute()
const bytes = useBytesFormatter()
const expanded = ref(false)
const messages = computed(() => ({
  checked: t('pypi_distributions.metadata.checked'),
  mismatch: t('pypi_distributions.metadata.mismatch'),
  no_hash: t('pypi_distributions.metadata.no_hash'),
  error: t('pypi_distributions.metadata.error'),
  unavailable: t('pypi_distributions.metadata.unavailable'),
}))
const filter = ref('')
const selected = ref('')
const {
  data: files,
  status,
  execute,
} = useFetch(
  () =>
    `/api/pypi/distributions/${encodeURIComponent(props.name)}/v/${encodeURIComponent(props.version)}`,
  { immediate: false, server: false },
)
const {
  data: details,
  status: inspectionStatus,
  execute: inspect,
  clear,
} = useFetch(
  () =>
    `/api/pypi/inspection/${encodeURIComponent(props.name)}/v/${encodeURIComponent(props.version)}`,
  { query: { filename: selected }, immediate: false, watch: false, server: false },
)

function openAnchor() {
  if (route.hash === '#distributions') expanded.value = true
}

onMounted(openAnchor)
watch(() => route.hash, openAnchor)
watch(expanded, open => {
  if (open && status.value === 'idle') execute()
})

function select(filename: string) {
  clear()
  selected.value = selected.value === filename ? '' : filename
  if (selected.value) inspect()
}

function fileType(type?: string) {
  if (type === 'bdist_wheel') return t('pypi_distributions.wheel')
  if (type === 'sdist') return t('pypi_distributions.source')
  return type
}

const filtered = computed(() => {
  const query = filter.value.trim().toLowerCase()
  return files.value?.filter(file =>
    [
      file.filename,
      fileType(file.type),
      file.platform,
      file.requiresPython,
      file.yanked ? t('pypi_distributions.yanked') : '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(query),
  )
})
</script>

<template>
  <section id="distributions" class="min-w-0 scroll-mt-20 border-t border-border text-sm">
    <div class="flex items-center">
      <h2 class="flex-1 min-w-0">
        <button
          type="button"
          :aria-expanded="expanded"
          aria-controls="distributions-content"
          class="flex items-center gap-2 min-h-11 w-full text-start text-fg-muted hover:text-fg focus-visible:outline-accent"
          @click="expanded = !expanded"
        >
          <span
            :class="expanded ? 'i-lucide:chevron-down' : 'i-lucide:chevron-right rtl-flip'"
            aria-hidden="true"
          />
          {{ t('pypi_distributions.title') }}
        </button>
      </h2>
      <LinkBase
        to="#distributions"
        classicon="i-lucide:link"
        class="size-11 justify-center"
        :aria-label="t('pypi_release.permalink', { section: t('pypi_distributions.title') })"
        @click="expanded = true"
      />
    </div>
    <div id="distributions-content" :hidden="!expanded" class="space-y-3 pb-4">
      <p v-if="status === 'error'" role="alert">
        {{ t('pypi_distributions.failed') }}
        <button class="underline" type="button" @click="execute()">{{ t('common.retry') }}</button>
      </p>
      <p v-else-if="!files" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="!files.length">{{ t('pypi_distributions.empty') }}</p>
      <template v-else>
        <input
          v-model="filter"
          type="search"
          name="distribution"
          autocomplete="off"
          :spellcheck="false"
          :aria-label="t('pypi_distributions.filter')"
          :placeholder="t('pypi_distributions.filter')"
          class="w-full rounded border border-border bg-bg px-3 py-2 text-base sm:text-sm"
        />
        <p v-if="!filtered?.length" role="status">{{ t('pypi_distributions.no_matches') }}</p>
        <table v-else class="w-full text-start table-fixed tabular-nums [overflow-wrap:anywhere]">
          <caption class="sr-only">
            {{ t('pypi_distributions.title') }}
          </caption>
          <thead class="text-fg-muted">
            <tr>
              <th class="text-start w-2/5">{{ t('pypi_distributions.file') }}</th>
              <th class="text-start">{{ t('pypi_distributions.compatibility') }}</th>
              <th class="text-end w-1/4">{{ t('pypi_distributions.download') }}</th>
            </tr>
          </thead>
          <tbody v-for="file in filtered" :key="file.filename" class="border-t border-border">
            <tr class="align-top">
              <td class="py-3 pe-2">
                <a
                  v-if="file.url"
                  :href="file.url"
                  class="underline font-mono"
                  translate="no"
                  download
                  >{{ file.filename }}</a
                >
                <span v-else>{{ file.filename }}</span>
                <div v-if="file.yanked" class="font-medium">
                  {{ t('pypi_distributions.yanked') }} {{ file.reason }}
                </div>
                <button
                  v-if="file.filename"
                  type="button"
                  class="block underline py-2 min-h-11 sm:min-h-6"
                  :aria-expanded="selected === file.filename"
                  @click="select(file.filename)"
                >
                  {{ t('pypi_distributions.inspect')
                  }}<span class="sr-only"> {{ file.filename }}</span>
                </button>
              </td>
              <td class="py-3 pe-2">
                <div>{{ fileType(file.type) }}</div>
                <div v-if="file.python" class="font-mono">
                  {{ file.python }} <span v-if="file.abi">· ABI {{ file.abi }}</span>
                </div>
                <div v-if="file.platform">{{ file.platform }}</div>
                <div v-if="file.requiresPython">Python {{ file.requiresPython }}</div>
              </td>
              <td class="py-3 text-end">
                <div v-if="file.size != null" :title="String(file.size)">
                  {{ bytes.format(file.size) }}
                </div>
                <DateTime
                  v-if="file.uploaded"
                  :datetime="file.uploaded"
                  date-style="medium"
                  class="text-fg-muted"
                />
              </td>
            </tr>
            <tr v-if="selected === file.filename">
              <td colspan="3" class="bg-bg-subtle p-3 space-y-2">
                <div v-for="(value, key) in file.hashes" :key="key">
                  <strong>{{ key }}</strong> <code translate="no">{{ value }}</code>
                </div>
                <p v-if="inspectionStatus === 'error'" role="alert">
                  {{ t('pypi_distributions.failed') }}
                  <button type="button" class="underline" @click="inspect()">
                    {{ t('common.retry') }}
                  </button>
                </p>
                <p v-else-if="!details" role="status">{{ t('common.loading') }}</p>
                <template v-else>
                  <h3 class="font-medium">{{ t('pypi_distributions.requirements') }}</h3>
                  <p>{{ messages[details.metadata.status] }}</p>
                  <template v-if="details.metadata.status === 'checked'">
                    <p v-if="details.metadata.python">Python {{ details.metadata.python }}</p>
                    <ul class="font-mono">
                      <li
                        v-for="(requirement, index) in details.metadata.requirements"
                        :key="index"
                      >
                        {{ requirement }}
                      </li>
                    </ul>
                  </template>
                  <h3 class="font-medium">{{ t('pypi_distributions.provenance') }}</h3>
                  <p v-if="!details.provenance">{{ t('pypi_distributions.failed') }}</p>
                  <p v-else-if="!details.provenance.length">
                    {{ t('pypi_distributions.no_attestations') }}
                  </p>
                  <template v-else>
                    <p>{{ t('pypi_distributions.unverified') }}</p>
                    <dl
                      v-for="(publisher, index) in details.provenance"
                      :key="index"
                      class="grid grid-cols-2"
                    >
                      <dt>{{ t('pypi_distributions.publisher') }}</dt>
                      <dd>{{ publisher.kind }}</dd>
                      <dt>{{ t('pypi_distributions.repository') }}</dt>
                      <dd>{{ publisher.repository ?? '—' }}</dd>
                      <dt>{{ t('pypi_distributions.workflow') }}</dt>
                      <dd>{{ publisher.workflow ?? '—' }}</dd>
                      <dt>{{ t('pypi_distributions.environment') }}</dt>
                      <dd>{{ publisher.environment ?? '—' }}</dd>
                    </dl>
                  </template>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
        <p
          v-if="files.some(file => file.platform === 'any' && file.abi === 'none')"
          class="text-fg-muted"
        >
          {{ t('pypi_distributions.universal') }}
        </p>
      </template>
    </div>
  </section>
</template>
