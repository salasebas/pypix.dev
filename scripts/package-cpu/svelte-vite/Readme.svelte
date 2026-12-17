<script lang="ts">
  let { html, payload }: { html: string; payload: string } = $props()
</script>

<section id="readme">
  <article class="readme max-w-[70ch] lg:max-w-none px-1" dir="auto">{@html html}</article>
  {@html `<script type="application/json">${payload}<\/script>`}
</section>
