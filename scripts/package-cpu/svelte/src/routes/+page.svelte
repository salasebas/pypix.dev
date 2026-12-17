<script lang="ts">
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<section id="readme">
  <article class="readme max-w-[70ch] lg:max-w-none px-1" dir="auto">{@html data.html}</article>
  {@html `<script type="application/json">${data.payload}<\/script>`}
</section>
