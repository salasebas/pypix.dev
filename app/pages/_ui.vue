<script setup lang="ts">
useHead({ title: 'UI primitives', meta: [{ name: 'robots', content: 'noindex' }] })

const colorMode = useColorMode()
const theme = useAfterHydration(toRef(colorMode, 'preference'), 'system')
const { accentColors, selectedAccentColor, setAccentColor } = useAccentColor()
const { backgroundThemes, selectedBackgroundTheme, setBackgroundTheme } = useBackgroundTheme()

const accent = useAfterHydration(
  computed({
    get: () => selectedAccentColor.value as string,
    set: value => {
      const color = accentColors.value.find(({ id }) => id === value)
      if (color) setAccentColor(color.id)
    },
  }),
  DEFAULT_SETTINGS.accentColorId,
)
const shade = useAfterHydration(
  computed({
    get: () => selectedBackgroundTheme.value as string,
    set: value => {
      const match = backgroundThemes.value.find(({ id }) => id === value)
      if (match) setBackgroundTheme(match.id)
    },
  }),
  DEFAULT_SETTINGS.preferredBackgroundTheme,
)
const toItems = (options: readonly { id: string; label: string }[]) =>
  options.map(({ id, label }) => ({ value: id, label }))

const SIZES = ['sm', 'md', 'lg'] as const
const INSTALLERS = [
  { value: 'uv', label: 'uv' },
  { value: 'pip', label: 'pip' },
  { value: 'poetry', label: 'Poetry' },
  { value: 'conda', label: 'Conda', disabled: true },
]
const RELEASES = Array.from({ length: 60 }, (_, index) => ({
  value: `3.${59 - index}.0`,
  label: `3.${59 - index}.0`,
}))
const PERIODS = [
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '1 year' },
]

const installer = shallowRef('uv')
const release = shallowRef('3.42.0')
const period = shallowRef(30)
const view = shallowRef<'cards' | 'table'>('cards')
const tab = shallowRef('overview')
const text = shallowRef('')
const tag = shallowRef('all')
const isOn = shallowRef(true)
const columns = ref({ version: true, downloads: false })
const modal = useTemplateRef('modal')
</script>

<template>
  <main class="container w-full flex-1 py-12">
    <h1 class="font-mono text-3xl font-medium">UI primitives</h1>
    <p class="mt-3 max-w-2xl text-fg-muted text-pretty">
      Every shared control in one place. Use these before writing a new one, and change the look
      here first. This page is left out of production builds.
    </p>

    <div
      class="sticky top-14 z-10 -mx-2 my-6 flex flex-wrap items-end gap-3 bg-bg px-2 py-3"
      role="group"
      aria-label="Appearance"
    >
      <SelectField
        id="gallery-theme"
        v-model="theme"
        label="Theme"
        size="sm"
        :items="[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]"
      />
      <SelectField
        id="gallery-shade"
        v-model="shade"
        label="Background"
        size="sm"
        :items="toItems(backgroundThemes)"
      />
      <SelectField
        id="gallery-accent"
        v-model="accent"
        label="Accent"
        size="sm"
        :items="toItems(accentColors)"
      />
    </div>

    <GallerySection name="ButtonBase" note="Actions. Join related ones with ButtonGroup.">
      <ButtonBase variant="primary">Primary</ButtonBase>
      <ButtonBase>Secondary</ButtonBase>
      <ButtonBase size="sm">Small</ButtonBase>
      <ButtonBase classicon="i-lucide:copy">With icon</ButtonBase>
      <ButtonBase classicon="i-lucide:x" aria-label="Close" />
      <ButtonBase disabled>Disabled</ButtonBase>
      <ButtonGroup>
        <ButtonBase>Left</ButtonBase>
        <ButtonBase>Middle</ButtonBase>
        <ButtonBase>Right</ButtonBase>
      </ButtonGroup>
    </GallerySection>

    <GallerySection name="LinkBase" note="Navigation, as text or as a button.">
      <LinkBase :to="{ name: 'about' }">Internal</LinkBase>
      <LinkBase to="https://pypi.org">External</LinkBase>
      <LinkBase :to="{ name: 'about' }" variant="button-secondary">Button link</LinkBase>
      <LinkBase :to="{ name: 'about' }" variant="button-primary">Primary link</LinkBase>
    </GallerySection>

    <GallerySection name="InputBase" note="Text fields in three sizes.">
      <InputBase
        v-for="size in SIZES"
        :key="size"
        v-model="text"
        :size
        :placeholder="`Size ${size}`"
        :aria-label="`Text field, size ${size}`"
      />
      <InputBase model-value="Disabled" disabled aria-label="Disabled text field" />
    </GallerySection>

    <GallerySection
      name="SelectField"
      note="Pick one value. SelectBase is the same control without a label."
    >
      <SelectField
        v-for="size in SIZES"
        :id="`gallery-select-${size}`"
        :key="size"
        v-model="installer"
        :label="`Size ${size}`"
        :size
        :items="INSTALLERS"
      />
      <SelectField id="gallery-long" v-model="release" label="Long list" :items="RELEASES" />
      <SelectField
        id="gallery-disabled"
        v-model="installer"
        label="Disabled"
        disabled
        :items="INSTALLERS"
      />
      <PackageManagerSelect />
    </GallerySection>

    <GallerySection name="MenuBase" note="A list of actions, links or toggles behind a button.">
      <MenuBase label="Actions">
        <template #trigger="{ props: trigger }">
          <ButtonBase v-bind="trigger">
            Actions
            <span class="popup-chevron i-lucide:chevron-down" aria-hidden="true" />
          </ButtonBase>
        </template>
        <MenuItem icon="i-lucide:copy">Copy name</MenuItem>
        <MenuItem icon="i-lucide:external-link" to="https://pypi.org">Open on PyPI</MenuItem>
        <MenuItem icon="i-lucide:trash-2" disabled>Delete</MenuItem>
      </MenuBase>
      <MenuBase label="Columns">
        <template #trigger="{ props: trigger }">
          <ButtonBase v-bind="trigger" classicon="i-lucide:columns-3-cog">Columns</ButtonBase>
        </template>
        <div class="popup-label font-mono" aria-hidden="true">Show columns</div>
        <MenuCheckboxItem v-model:checked="columns.version" value="version"
          >Version</MenuCheckboxItem
        >
        <MenuCheckboxItem v-model:checked="columns.downloads" value="downloads">
          Downloads
        </MenuCheckboxItem>
      </MenuBase>
    </GallerySection>

    <GallerySection name="PopoverBase" note="A small panel for content a menu can't hold.">
      <PopoverBase label="Diff options" class="w-72">
        <template #trigger="{ props: trigger }">
          <ButtonBase v-bind="trigger" classicon="i-lucide:settings">Options</ButtonBase>
        </template>
        <div class="p-3"><SettingsToggle v-model="isOn" label="Word wrap" /></div>
      </PopoverBase>
    </GallerySection>

    <GallerySection name="TooltipApp" note="A short hint on hover or focus.">
      <TooltipApp text="Copied from PyPI"><ButtonBase>Hover me</ButtonBase></TooltipApp>
    </GallerySection>

    <GallerySection
      name="SegmentedControl"
      note="Switch between two to five views of the same data."
    >
      <SegmentedControl v-model="period" label="Period" :options="PERIODS" />
      <SegmentedControl v-model="period" label="Period, compact" :options="PERIODS" compact />
      <ViewModeToggle v-model="view" />
    </GallerySection>

    <GallerySection name="TabRoot" note="Switch between panels of different content.">
      <TabRoot v-model="tab" id-prefix="gallery">
        <TabList ariaLabel="Example tabs">
          <TabItem value="overview">Overview</TabItem>
          <TabItem value="files">Files</TabItem>
        </TabList>
        <TabPanel value="overview" class="pt-3 text-sm text-fg-muted">Overview panel</TabPanel>
        <TabPanel value="files" class="pt-3 text-sm text-fg-muted">Files panel</TabPanel>
      </TabRoot>
    </GallerySection>

    <GallerySection name="SettingsToggle" note="A setting that applies right away.">
      <div class="w-72"><SettingsToggle v-model="isOn" label="Instant search" /></div>
    </GallerySection>

    <GallerySection name="Tags" note="TagStatic labels things. TagRadioButton filters by one.">
      <TagStatic>library</TagStatic>
      <TagStatic variant="ghost">ghost</TagStatic>
      <TagRadioButton v-for="value in ['all', 'wheels']" :key="value" v-model="tag" :value>
        {{ value }}
      </TagRadioButton>
    </GallerySection>

    <GallerySection name="Disclosure" note="Shows and hides details in the page.">
      <Disclosure title="Release files" class="w-full">
        <p class="pb-3 ps-6 text-sm text-fg-muted">Two wheels and one source archive.</p>
      </Disclosure>
      <Disclosure title="Small" size="sm" class="w-full">
        <p class="pb-3 ps-5 text-sm text-fg-muted">The compact version, for sidebars.</p>
      </Disclosure>
    </GallerySection>

    <GallerySection name="ScrollArea" note="Scrolls inside a box without taking width for the bar.">
      <div class="w-64 overflow-hidden rounded-lg border border-border bg-bg-subtle">
        <ScrollArea class="max-h-40 p-3" tabindex="0" role="group" aria-label="Releases">
          <p v-for="{ label } in RELEASES" :key="label" class="font-mono text-sm">{{ label }}</p>
        </ScrollArea>
      </div>
    </GallerySection>

    <GallerySection name="Alert" note="Something the reader needs to notice.">
      <Alert variant="warning" title="Yanked release" class="w-full">Choose a newer one.</Alert>
      <Alert variant="error" title="Could not load" class="w-full">PyPI did not answer.</Alert>
    </GallerySection>

    <GallerySection name="BaseCard" note="One result in a list.">
      <BaseCard class="w-full"><span class="font-mono">requests</span></BaseCard>
      <BaseCard class="w-full" is-exact-match><span class="font-mono">Exact match</span></BaseCard>
    </GallerySection>

    <GallerySection name="Modal" note="A task that needs the whole attention of the reader.">
      <ButtonBase aria-haspopup="dialog" @click="modal?.showModal()">Open modal</ButtonBase>
      <ClientOnly>
        <Modal id="gallery-modal" ref="modal" modal-title="Example modal" class="max-w-md">
          <SelectField
            id="gallery-modal-select"
            v-model="installer"
            label="Installer"
            :items="INSTALLERS"
          />
        </Modal>
      </ClientOnly>
    </GallerySection>

    <GallerySection name="ProgressBar" note="How much of a known total is done.">
      <ProgressBar :val="64" label="64 percent" />
    </GallerySection>

    <GallerySection
      name="Skeletons"
      note="Placeholders. Give each one the corner class of the element it stands for."
    >
      <SkeletonInline class="h-5 w-32" />
      <SkeletonBlock class="h-10 w-28 rounded-md" />
      <SkeletonBlock class="h-24 w-full rounded-lg" />
    </GallerySection>
  </main>
</template>
