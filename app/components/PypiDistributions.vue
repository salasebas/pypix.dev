<script setup lang="ts">
const props = defineProps<{ name: string; version: string }>()
const { t } = useI18n()
const route = useRoute()
const bytes = useBytesFormatter()
const expanded = ref(false)
const filter = ref('')
const inspected = ref(new Set<string>())
const {
  data: files,
  status,
  execute,
} = useFetch(
  () =>
    `/api/pypi/distributions/${encodeURIComponent(props.name)}/v/${encodeURIComponent(props.version)}`,
  { immediate: false, server: false },
)

function toggleInspection(filename: string) {
  if (!inspected.value.delete(filename)) inspected.value.add(filename)
}

function openAnchor() {
  if (route.hash === '#distributions') expanded.value = true
}

onMounted(openAnchor)
watch(() => route.hash, openAnchor)
watch(expanded, open => {
  if (open && status.value === 'idle') execute()
})

function fileType(type?: string) {
  if (type === 'bdist_wheel') return t('pypi_distributions.wheel')
  if (type === 'sdist') return t('pypi_distributions.source')
  return type
}

const filtered = computed(() => {
  const query = filter.value.trim().toLowerCase()
  const matches = files.value?.filter(file =>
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
  return new Set(matches)
})
</script>

<template>
  <section id="distributions" class="min-w-0 scroll-mt-20 border-t border-border text-sm">
    <Disclosure
      v-model:open="expanded"
      :loading="!files && status !== 'error'"
      :heading-level="2"
      :title="t('pypi_distributions.title')"
    >
      <template #actions>
        <LinkBase
          to="#distributions"
          classicon="i-lucide:link"
          class="size-11 justify-center"
          :aria-label="t('pypi_release.permalink', { section: t('pypi_distributions.title') })"
          @click="expanded = true"
        />
      </template>
      <div class="space-y-3 pb-4">
        <p v-if="status === 'error'" role="alert">
          {{ t('pypi_distributions.failed') }}
          <button class="underline" type="button" @click="execute()">
            {{ t('common.retry') }}
          </button>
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
          <p v-if="!filtered.size" role="status">{{ t('pypi_distributions.no_matches') }}</p>
          <table
            v-show="filtered.size"
            class="w-full text-start table-fixed tabular-nums [overflow-wrap:anywhere]"
          >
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
            <tbody
              v-for="file in files"
              v-show="filtered.has(file)"
              :key="file.filename"
              class="border-t border-border"
            >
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
                    class="block underline cursor-pointer py-2 min-h-11 sm:min-h-6"
                    :aria-expanded="inspected.has(file.filename)"
                    @click="toggleInspection(file.filename)"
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
              <tr v-if="file.filename">
                <td colspan="3">
                  <PypiInspection
                    :open="inspected.has(file.filename)"
                    :name
                    :version
                    :filename="file.filename"
                    :hashes="file.hashes"
                  />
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
    </Disclosure>
  </section>
</template>
