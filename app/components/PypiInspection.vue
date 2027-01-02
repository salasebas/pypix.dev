<script setup lang="ts">
const props = defineProps<{
  open: boolean
  name: string
  version: string
  filename: string
  hashes?: Record<string, string>
}>()
const { t } = useI18n()
const messages = computed(() => ({
  checked: t('pypi_distributions.metadata.checked'),
  mismatch: t('pypi_distributions.metadata.mismatch'),
  no_hash: t('pypi_distributions.metadata.no_hash'),
  error: t('pypi_distributions.metadata.error'),
  unavailable: t('pypi_distributions.metadata.unavailable'),
}))
const {
  data: details,
  status,
  execute,
} = useFetch(
  () =>
    `/api/pypi/inspection/${encodeURIComponent(props.name)}/v/${encodeURIComponent(props.version)}`,
  { query: { filename: props.filename }, immediate: false, server: false },
)

watch(
  () => props.open,
  isOpen => {
    if (isOpen && status.value === 'idle') execute()
  },
  { immediate: true },
)
</script>

<template>
  <CollapsiblePanel :open :loading="!details && status !== 'error'">
    <div class="bg-bg-subtle p-3 space-y-2">
      <div v-for="(value, key) in hashes" :key="key">
        <strong>{{ key }}</strong> <code translate="no">{{ value }}</code>
      </div>
      <p v-if="status === 'error'" role="alert">
        {{ t('pypi_distributions.failed') }}
        <button type="button" class="underline" @click="execute()">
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
            <li v-for="(requirement, index) in details.metadata.requirements" :key="index">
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
    </div>
  </CollapsiblePanel>
</template>
