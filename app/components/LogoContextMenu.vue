<script setup lang="ts">
import { Menu, MenuContent, MenuContextTrigger } from '@ui-sdk/vue/menu'

defineOptions({ inheritAttrs: false })

const copied = shallowRef(false)

async function copySvg() {
  try {
    // Build the ClipboardItem synchronously so Safari keeps the user-gesture context.
    // The blob *value* can be a promise — Safari resolves it while the gesture is still valid.
    const textPromise = fetch('/logo.svg').then(r => r.text())
    const item = new ClipboardItem({
      'text/plain': textPromise.then(t => new Blob([t], { type: 'text/plain' })),
    })
    await navigator.clipboard.write([item])
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    // Fallback for older browsers that don't support ClipboardItem with promises
    const res = await fetch('/logo.svg')
    const svg = await res.text()
    const textarea = document.createElement('textarea')
    textarea.value = svg
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  }
  await new Promise(resolve => setTimeout(resolve, 1000))
}
</script>

<template>
  <Menu>
    <MenuContextTrigger class="contents" v-bind="$attrs">
      <slot />
    </MenuContextTrigger>
    <MenuContent class="popup" :collision-padding="8">
      <MenuItem
        :icon="copied ? 'i-lucide:check text-badge-green' : 'i-lucide:copy'"
        @select="copySvg"
      >
        {{ copied ? $t('logo_menu.copied') : $t('logo_menu.copy_svg') }}
      </MenuItem>
      <MenuItem icon="i-lucide:palette" :to="{ name: 'brand' }">
        {{ $t('logo_menu.browse_brand') }}
      </MenuItem>
    </MenuContent>
  </Menu>
</template>
