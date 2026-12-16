<script setup lang="ts">
const props = defineProps<{
  packageUrl: string
}>()

const compactNumberFormatter = useCompactNumberFormatter()

function extractPackageFromRef(ref: string) {
  return /https:\/\/npmx.dev\/package\/(?<pkg>.*)/.exec(ref)?.groups?.pkg ?? ref
}

const name = computed(() => extractPackageFromRef(props.packageUrl))

const { data: likesData, status: likesStatus } = useFetch(() => `/api/social/likes/${name.value}`, {
  default: () => ({ totalLikes: 0 }),
  server: false,
})
</script>

<template>
  <NuxtLink :to="packageRoute(name)">
    <BaseCard class="font-mono flex justify-between min-w-0">
      <span class="truncate min-w-0" :title="name">{{ name }}</span>
      <div class="flex items-center gap-4 justify-between shrink-0">
        <ClientOnly>
          <span v-if="likesStatus === 'success'" class="inline-flex items-center gap-1.5 text-sm">
            <span class="i-lucide-heart w-4 h-4" aria-hidden="true" />
            <span class="sr-only">{{ $t('profile.likes') }}</span>
            {{ compactNumberFormatter.format(likesData.totalLikes) }}
          </span>
        </ClientOnly>
        <p class="transition-transform duration-150 group-hover:rotate-45 pb-1">↗</p>
      </div>
    </BaseCard>
  </NuxtLink>
</template>
