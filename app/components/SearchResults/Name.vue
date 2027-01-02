<script setup lang="ts">
defineProps<{
  name: string
  index?: number
  selecting?: boolean
}>()

const { isPackageSelected, togglePackageSelection, canSelectMore } = usePackageSelection()
</script>

<template>
  <label
    v-if="selecting"
    class="after:(content-[''] absolute inset-0)"
    :class="canSelectMore || isPackageSelected(name) ? 'cursor-pointer' : 'cursor-not-allowed'"
    dir="ltr"
  >
    <input
      type="checkbox"
      class="sr-only"
      :checked="isPackageSelected(name)"
      :disabled="!canSelectMore && !isPackageSelected(name)"
      :data-result-index="index"
      @change="togglePackageSelection(name)"
    />
    {{ name }}
  </label>
  <NuxtLink
    v-else
    :to="packageRoute(name)"
    prefetch-on="interaction"
    class="after:(content-[''] absolute inset-0)"
    :data-result-index="index"
    dir="ltr"
    >{{ name }}</NuxtLink
  >
</template>
