<script setup lang="ts">
import { parseLicenseExpression } from '#shared/utils/spdx'

const props = defineProps<{
  license: string
}>()

const dialog = useTemplateRef('dialog')
const dialogId = useId()
const showFullText = computed(() => {
  const value = props.license.trim()
  return value.length > 64 || value.includes('\n')
})
const tokens = computed(() => parseLicenseExpression(props.license))

const hasAnyValidLicense = computed(() => tokens.value.some(t => t.type === 'license' && t.url))
</script>

<template>
  <template v-if="showFullText">
    <button
      type="button"
      aria-haspopup="dialog"
      :aria-controls="dialogId"
      class="link-subtle inline-flex items-center gap-1.5 min-h-6 text-start active:text-fg"
      @click="dialog?.showModal()"
    >
      <span class="underline underline-offset-3">{{ $t('package.license.view') }}</span>
      <span class="i-lucide:scale size-3.5 shrink-0" aria-hidden="true" />
    </button>
    <Modal ref="dialog" :id="dialogId" :modal-title="$t('package.stats.license')" class="max-w-2xl">
      <p
        dir="auto"
        class="font-sans text-base leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
      >
        {{ license }}
      </p>
    </Modal>
  </template>
  <span
    v-else
    class="inline-flex items-baseline gap-x-1.5 flex-wrap gap-y-0.5 [overflow-wrap:anywhere]"
  >
    <template v-for="(token, i) in tokens" :key="i">
      <a
        v-if="token.type === 'license' && token.url"
        :href="token.url"
        target="_blank"
        rel="noopener noreferrer"
        class="link-subtle"
        :title="$t('package.license.view_spdx')"
      >
        {{ token.value }}
      </a>
      <span v-else-if="token.type === 'license'">{{ token.value }}</span>
      <span v-else-if="token.type === 'operator'" class="text-4xs">{{ token.value }}</span>
    </template>
    <span
      v-if="hasAnyValidLicense"
      class="i-lucide:scale w-3.5 h-3.5 text-fg-subtle flex-shrink-0 self-center"
      aria-hidden="true"
    />
  </span>
</template>
