<script setup lang="ts">
defineProps<{ name: string; note: string }>()
</script>

<template>
  <section
    :id="name.toLowerCase().replaceAll(' ', '-')"
    class="border-t border-border py-8 scroll-mt-20"
  >
    <div class="grid gap-x-8 gap-y-4 md:grid-cols-[14rem_1fr]">
      <div>
        <h2 class="font-mono text-sm font-medium text-fg">{{ name }}</h2>
        <p class="mt-1 text-sm text-fg-muted text-pretty">{{ note }}</p>
      </div>
      <div class="min-w-0 flex flex-wrap items-center gap-3"><slot /></div>
    </div>
  </section>
</template>
