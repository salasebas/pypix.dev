<script setup lang="ts">
import type { SlimPackument } from '#shared/types/npm-registry'
import type { ReleaseNotes } from '#shared/types/release-notes'
import { GIT_PROVIDER_NAMES } from '#shared/utils/git-providers'

const props = defineProps<{ pkg: SlimPackument; version: string }>()
const { t } = useI18n()
const route = useRoute()
const expanded = shallowRef(false)

const {
  data: notes,
  status,
  execute: loadNotes,
} = useFetch<ReleaseNotes>(
  () =>
    `/api/pypi/release-notes/${encodeURIComponent(props.pkg.name)}/v/${encodeURIComponent(props.version)}`,
  { immediate: false, server: false, retry: 0 },
)

const viewOnGitProvider = useViewOnGitProvider(() =>
  notes.value?.status === 'matched' ? notes.value.provider : null,
)
const { copied, copy } = useClipboard({ copiedDuring: 2000 })

function openAnchor() {
  if (/^#release-notes(?:-|$)/.test(route.hash)) expanded.value = true
}

onMounted(openAnchor)
watch(() => route.hash, openAnchor)
watch(notes, async () => {
  await nextTick()
  if (route.hash.startsWith('#release-notes-'))
    document.getElementById(decodeURIComponent(route.hash.slice(1)))?.scrollIntoView()
})
watch(expanded, open => {
  if (open && status.value === 'idle') loadNotes()
})
</script>

<template>
  <section
    id="release-notes"
    class="min-w-0 scroll-mt-20 border-b border-border text-sm [overflow-wrap:anywhere]"
  >
    <Disclosure
      v-model:open="expanded"
      :loading="!notes && status !== 'error'"
      :heading-level="2"
      :title="t('release_notes.title')"
    >
      <template #actions>
        <LinkBase
          to="#release-notes"
          classicon="i-lucide:link"
          class="size-11 justify-center"
          :aria-label="t('pypi_release.permalink', { section: t('release_notes.title') })"
          @click="expanded = true"
        />
      </template>
      <div class="space-y-3 pb-4 ps-6">
        <p v-if="status === 'error'" role="alert">
          {{ t('release_notes.failed') }}
          <button type="button" class="underline" @click="loadNotes()">
            {{ t('common.retry') }}
          </button>
        </p>
        <p v-else-if="!notes" role="status">{{ t('common.loading') }}</p>
        <p v-else-if="notes.status === 'unsupported'">{{ t('release_notes.unsupported') }}</p>
        <template v-else-if="notes.status === 'unmatched'">
          <p>
            {{
              t('release_notes.unmatched', {
                provider: GIT_PROVIDER_NAMES[notes.provider],
                version,
              })
            }}
          </p>
          <p v-if="notes.latest">
            {{ t('release_notes.latest') }}
            <LinkBase :to="notes.latest.url">{{ notes.latest.tag }}</LinkBase>
          </p>
        </template>
        <template v-else>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <LinkBase :to="notes.url" :title="notes.tag">{{ viewOnGitProvider }}</LinkBase>
            <ButtonBase
              v-if="notes.html"
              size="sm"
              class="ms-auto min-h-11 sm:min-h-8"
              :classicon="copied ? 'i-lucide:check' : 'i-lucide:copy'"
              :aria-label="copied ? t('common.copied') : t('release_notes.copy')"
              @click="copy(notes.markdown)"
            >
              {{ copied ? t('common.copied') : t('common.copy') }}
            </ButtonBase>
          </div>
          <Readme
            v-if="notes.html"
            :html="notes.html"
            class="px-0! [&>:first-child]:mt-0! [&>:last-child]:mb-0!"
          />
          <p v-else>{{ t('release_notes.empty') }}</p>
        </template>
      </div>
    </Disclosure>
  </section>
</template>
