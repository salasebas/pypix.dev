<script setup lang="ts">
/** The list a select opens. Fill it with `SelectOption`. */
import { SelectContent, SelectList } from '@ui-sdk/vue/select'
</script>

<template>
  <SelectContent class="popup select-popup" align="start" :side-offset="4" :collision-padding="8">
    <ScrollArea class="popup-scroll" tabindex="-1">
      <SelectList><slot /></SelectList>
    </ScrollArea>
  </SelectContent>
</template>

<style scoped>
.select-popup {
  min-inline-size: var(--anchor-width);
}
</style>
