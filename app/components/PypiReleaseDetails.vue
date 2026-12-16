<script setup lang="ts">
import type { SlimPackument } from '#shared/types/npm-registry'

const props = defineProps<{
  pkg: SlimPackument
  version: string
}>()

const sections = ['requirements', 'advisories', 'people', 'release-metadata'] as const
const labels = computed(() => ({
  'requirements': $t('pypi_release.requirements'),
  'advisories': $t('pypi_release.advisories'),
  'people': $t('pypi_release.people'),
  'release-metadata': $t('pypi_release.release-metadata'),
}))
const expanded = reactive(new Set<string>())
const route = useRoute()

const {
  data: release,
  status,
  execute,
} = useAsyncData(
  `release:${props.pkg.name}:${props.version}`,
  async (_, { signal }) => {
    const data = await $fetch<SlimPackument>(
      `/api/pypi/package/${encodeURIComponent(props.pkg.name)}`,
      {
        query: { version: props.version },
        signal,
        retry: 0,
      },
    )
    if (!data.pypi) throw createError({ statusCode: 404 })
    return data.pypi
  },
  { immediate: false, server: false },
)
watch(
  () => expanded.size,
  size => {
    if (size && status.value === 'idle') execute()
  },
)

function openAnchor() {
  const id = route.hash.slice(1)
  if (sections.some(section => section === id)) expanded.add(id)
}

onMounted(openAnchor)
watch(() => route.hash, openAnchor)

function toggle(section: string) {
  if (expanded.has(section)) expanded.delete(section)
  else expanded.add(section)
}

const contacts = computed(() => [
  { title: $t('pypi_release.authors'), people: props.pkg.author ? [props.pkg.author] : [] },
  { title: $t('pypi_release.maintainers'), people: props.pkg.maintainers ?? [] },
])

const metadata = computed(() => {
  if (!release.value) return []
  return [
    {
      label: $t('pypi_release.content_type'),
      values: release.value.contentType ? [release.value.contentType] : [],
    },
    {
      label: $t('pypi_release.license_expression'),
      values: release.value.licenseExpression ? [release.value.licenseExpression] : [],
    },
    { label: $t('pypi_release.license_files'), values: release.value.licenseFiles },
    { label: $t('pypi_release.keywords'), values: props.pkg.keywords ?? [] },
    { label: $t('pypi_release.platforms'), values: release.value.platforms },
    { label: $t('pypi_release.dynamic'), values: release.value.dynamic },
    { label: $t('pypi_release.classifiers'), values: release.value.classifiers },
  ].filter(field => field.values.length)
})

const links = computed(() => Object.entries(release.value?.urls ?? {}))
</script>

<template>
  <div class="min-w-0 divide-y divide-border text-sm [overflow-wrap:anywhere]">
    <section v-for="section in sections" :id="section" :key="section" class="scroll-mt-20">
      <div class="flex items-center">
        <h2 class="flex-1 min-w-0">
          <button
            type="button"
            :aria-expanded="expanded.has(section)"
            :aria-controls="`${section}-content`"
            class="flex items-center gap-2 min-h-11 w-full text-start text-fg-muted hover:text-fg focus-visible:outline-accent"
            @click="toggle(section)"
          >
            <span
              :class="
                expanded.has(section) ? 'i-lucide:chevron-down' : 'i-lucide:chevron-right rtl-flip'
              "
              aria-hidden="true"
            />
            {{ labels[section] }}
            <span
              v-if="section === 'requirements' && pkg.releaseCounts?.requirements != null"
              class="font-mono text-xs"
            >
              {{ $n(pkg.releaseCounts.requirements) }}
            </span>
            <span
              v-if="section === 'advisories' && pkg.releaseCounts?.advisories != null"
              class="font-mono text-xs"
            >
              {{ $n(pkg.releaseCounts.advisories) }}
            </span>
          </button>
        </h2>
        <LinkBase
          :to="`#${section}`"
          classicon="i-lucide:link"
          class="size-11 justify-center"
          :aria-label="$t('pypi_release.permalink', { section: labels[section] })"
          @click="expanded.add(section)"
        />
      </div>
      <div :id="`${section}-content`" :hidden="!expanded.has(section)" class="pb-4 ps-6 space-y-3">
        <p v-if="expanded.has(section) && status === 'error'" role="alert">
          {{ $t('pypi_release.unavailable') }}
          <button type="button" class="underline" @click="execute()">
            {{ $t('common.retry') }}
          </button>
        </p>
        <p v-else-if="expanded.has(section) && !release" role="status">
          {{ $t('common.loading') }}
        </p>
        <template v-else-if="expanded.has(section) && release">
          <PypiRequirements v-if="section === 'requirements'" :release="release" />

          <template v-else-if="section === 'advisories'">
            <p v-if="!release.advisories">{{ $t('pypi_release.unavailable') }}</p>
            <p v-else-if="!release.advisories.length">
              {{ $t('pypi_release.no_advisories', { version }) }}
            </p>
            <article
              v-for="advisory in release.advisories"
              :key="advisory.ids[0]"
              class="space-y-1"
            >
              <h3 class="font-mono" translate="no">{{ advisory.ids.join(' · ') }}</h3>
              <p v-if="advisory.summary">{{ advisory.summary }}</p>
              <p>{{ $t('pypi_release.reported', { name: pkg.name, version }) }}</p>
              <p v-if="advisory.fixedIn.length">
                {{ $t('pypi_release.fixes', { versions: advisory.fixedIn.join(', ') }) }}
              </p>
              <p v-else-if="advisory.sources.some(source => !source.withdrawn)">
                {{ $t('pypi_release.no_fixes') }}
              </p>
              <ul>
                <li v-for="source in advisory.sources" :key="source.id">
                  <LinkBase :to="source.link ?? undefined" :disabled="!source.link">{{
                    source.id
                  }}</LinkBase>
                  <span v-if="source.withdrawn">
                    {{ $t('pypi_release.withdrawn') }}
                    <DateTime :datetime="source.withdrawn" date-style="medium"
                  /></span>
                </li>
              </ul>
            </article>
          </template>

          <template v-else-if="section === 'people'">
            <div v-for="group in contacts" :key="group.title">
              <h3 class="text-fg-muted">{{ group.title }}</h3>
              <p v-if="!group.people.length">{{ $t('pypi_release.unavailable') }}</p>
              <p v-for="(person, index) in group.people" :key="index">
                {{ person.name }} {{ person.email }}
              </p>
            </div>
            <div>
              <h3 class="text-fg-muted">{{ $t('pypi_release.ownership') }}</h3>
              <p v-if="!release.ownership?.organization && !release.ownership?.roles.length">
                {{ $t('pypi_release.unavailable') }}
              </p>
              <ul v-else-if="release.ownership">
                <li v-if="release.ownership.organization">
                  <LinkBase
                    :to="`https://pypi.org/org/${encodeURIComponent(release.ownership.organization)}/`"
                    >{{ release.ownership.organization }}</LinkBase
                  >
                  {{ $t('pypi_release.organization') }}
                </li>
                <li v-for="{ role, user } in release.ownership.roles" :key="user">
                  <LinkBase :to="`https://pypi.org/user/${encodeURIComponent(user)}/`">{{
                    user
                  }}</LinkBase>
                  {{ role }}
                </li>
              </ul>
            </div>
          </template>

          <template v-else>
            <ul v-if="links.length" class="flex flex-wrap gap-x-4 gap-y-2">
              <li v-for="[label, url] in links" :key="label" class="min-w-0">
                <LinkBase :to="url" class="max-w-full">{{ label || url }}</LinkBase>
              </li>
            </ul>
            <dl v-if="metadata.length" class="space-y-3">
              <div v-for="field in metadata" :key="field.label">
                <dt class="text-fg-muted">{{ field.label }}</dt>
                <dd v-for="(value, index) in field.values" :key="index" translate="no">
                  {{ value }}
                </dd>
              </div>
            </dl>
            <p v-else-if="!links.length">{{ $t('pypi_release.unavailable') }}</p>
          </template>
        </template>
      </div>
    </section>
  </div>
</template>
