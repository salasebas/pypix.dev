<script setup lang="ts">
defineProps<{ names: string[] }>()
</script>

<template>
  <section aria-labelledby="projects-heading">
    <h2 id="projects-heading" class="text-xs text-fg-subtle uppercase tracking-wider mb-3">
      {{ $t('compare.projects.title') }}
    </h2>
    <table class="w-full table-fixed text-sm [overflow-wrap:anywhere]">
      <thead class="text-xs text-fg-muted align-bottom">
        <tr>
          <th scope="col" class="w-1/3 pb-2 text-start font-normal">
            {{ $t('compare.projects.name') }}
          </th>
          <th scope="col" class="pb-2 ps-3 text-start font-normal">
            {{ $t('pypi_overview.status') }}
          </th>
          <th scope="col" class="w-1/4 pb-2 ps-3 text-end font-normal">
            {{ $t('compare.projects.downloads') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <CompareProjectRow v-for="name in names" :key="name" :name />
      </tbody>
    </table>
    <i18n-t
      keypath="compare.projects.note"
      tag="p"
      scope="global"
      class="mt-2 text-xs text-fg-muted text-pretty"
    >
      <template #source>
        <LinkBase to="https://pypistats.org/">PyPI Stats</LinkBase>
      </template>
    </i18n-t>
  </section>
</template>
