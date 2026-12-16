<script setup lang="ts">
import type { CommandPaletteContextCommandInput } from '~/types/command-palette'
import { getSafeHttpUrl } from '#shared/utils/url'

const route = useRoute('profile-identity')
const identity = computed(() => route.params.identity)

const { data: profile, error: profileError } = await useFetch<NPMXProfile>(
  () => `/api/social/profile/${identity.value}`,
  {
    default: () => ({
      displayName: identity.value,
      description: '',
      website: '',
      recordExists: false,
    }),
  },
)
if (!profile.value || profileError.value?.statusCode === 404) {
  throw createError({
    statusCode: 404,
    statusMessage: $t('profile.not_found'),
    message: $t('profile.not_found_message', { handle: identity.value }),
  })
}

const { data: likes, status } = useProfileLikes(identity)

const showInviteSection = computed(() => {
  return (
    profile.value.recordExists === false &&
    status.value === 'success' &&
    !likes.value?.records?.length
  )
})

const safeProfileWebsiteUrl = computed(() => getSafeHttpUrl(profile.value.website))

useCommandPaletteContextCommands(
  computed((): CommandPaletteContextCommandInput[] => {
    const commands: CommandPaletteContextCommandInput[] = []

    if (safeProfileWebsiteUrl.value) {
      commands.push({
        id: 'profile-website',
        group: 'links',
        label: $t('profile.website'),
        keywords: [profile.value.website ?? '', profile.value.handle ?? identity.value],
        iconClass: 'i-lucide:link',
        href: safeProfileWebsiteUrl.value,
      })
    }

    return commands
  }),
)

useSeoMeta({
  title: () => $t('profile.seo_title', { handle: identity.value }),
  description: () => $t('profile.seo_description', { handle: identity.value }),
})

defineOgImage(
  'Profile.takumi',
  {
    handle: () => profile.value.handle || identity.value,
    displayName: () => profile.value.displayName || '',
    description: () => profile.value.description || '',
  },
  {
    alt: () =>
      `Profile card for ${profile.value.displayName || profile.value.handle || identity.value}`,
  },
)
</script>

<template>
  <main class="container flex-1 flex flex-col py-8 sm:py-12 w-full">
    <!-- Header -->
    <header class="mb-8 pb-8 border-b border-border">
      <div class="flex flex-col flex-wrap gap-4">
        <h1 v-if="profile.displayName" class="font-mono text-2xl sm:text-3xl font-medium">
          {{ profile.displayName }}
        </h1>
        <p v-if="profile.description">{{ profile.description }}</p>
        <div class="flex gap-4 items-center font-mono text-sm">
          <h2>@{{ profile.handle ?? identity }}</h2>
          <LinkBase
            v-if="safeProfileWebsiteUrl"
            :to="safeProfileWebsiteUrl"
            classicon="i-lucide:link"
          >
            {{ profile.website }}
          </LinkBase>
        </div>
      </div>
    </header>

    <section class="flex flex-col gap-8">
      <h2
        class="font-mono text-2xl sm:text-3xl font-medium min-w-0 break-words"
        :title="$t('profile.likes')"
        dir="ltr"
      >
        {{ $t('profile.likes') }}
        <span v-if="likes">({{ likes.records?.length ?? 0 }})</span>
      </h2>
      <div v-if="status === 'pending'" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SkeletonBlock v-for="i in 4" :key="i" class="h-16 rounded-lg" />
      </div>
      <div v-else-if="status === 'error'">
        <p>{{ $t('common.error') }}</p>
      </div>
      <div v-else-if="likes?.records" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PackageLikeCard v-for="like in likes.records" :packageUrl="like.value.subjectRef" />
      </div>

      <!-- Invite section: shown when user does not have npmx profile or any like lexicons -->
      <div
        v-if="showInviteSection"
        class="flex flex-col items-start gap-4 p-6 bg-bg-subtle border border-border rounded-lg"
      >
        <p class="text-fg-muted">
          {{ $t('profile.invite.message') }}
        </p>
      </div>
    </section>
  </main>
</template>
