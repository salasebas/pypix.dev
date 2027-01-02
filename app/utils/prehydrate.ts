/**
 * Initialize user preferences before hydration to prevent flash/layout shift.
 * This sets CSS custom properties and data attributes that CSS can use
 * to show the correct content before Vue hydration occurs.
 *
 * Call this in app.vue or any page that needs early access to user preferences.
 */
export function initPreferencesOnPrehydrate() {
  // Callback is stringified by Nuxt - external variables won't be available.
  // All constants must be hardcoded inside the callback.
  onPrehydrate(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.userAgent)) {
      document.documentElement.dataset.platform = 'apple'
    }

    // Valid accent color IDs (must match --swatch-* variables defined in main.css)
    const accentColorIds = new Set<string>([
      'python',
      'menta',
      'iris',
      'sky',
      'coral',
      'neutral',
    ] satisfies typeof ACCENT_COLOR_IDS)

    // Valid package manager IDs
    const validPMs = new Set(['uv', 'pip', 'poetry', 'pipenv', 'conda'])

    // Read settings from localStorage
    const settings: Partial<AppSettings> & { colorPalette?: unknown } =
      JSON.parse(localStorage.getItem('npmx-settings') || '{}') ?? {}

    const { dataset } = document.documentElement
    const palette =
      ['Python', 'Menta', 'Coral', 'Iris', 'Original']
        .find(name => name === settings.colorPalette)
        ?.toLowerCase() ?? 'python'
    // Must match RETIRED_ACCENT_COLORS and RETIRED_BACKGROUND_THEMES
    const retiredAccents = new Map<string, string>([
      ['amber', 'coral'],
      ['emerald', 'menta'],
      ['violet', 'iris'],
      ['magenta', 'iris'],
    ])
    const retiredBackgrounds = new Set<string>(['stone', 'zinc', 'slate'])
    const savedAccent: string = settings.accentColorId ?? ''
    const accent = retiredAccents.get(savedAccent) ?? savedAccent
    const savedBackground: string = settings.preferredBackgroundTheme ?? ''
    const background = retiredBackgrounds.has(savedBackground) ? 'neutral' : savedBackground
    const backgrounds = ['python', 'menta', 'iris', 'coral', 'neutral', 'black']
    dataset.accent =
      accent && accentColorIds.has(accent) ? accent : palette === 'original' ? 'sky' : palette
    dataset.bgTheme =
      background && backgrounds.includes(background)
        ? background
        : palette === 'original'
          ? 'neutral'
          : palette

    let pm =
      settings.pythonInstaller && validPMs.has(settings.pythonInstaller)
        ? settings.pythonInstaller
        : 'uv'

    // Support package manager preference in query string (for example, ?pm=pip)
    const queryPM = new URLSearchParams(window.location.search).get('pm')
    if (queryPM && validPMs.has(queryPM)) {
      pm = queryPM as typeof pm
      localStorage.setItem('npmx-pm', JSON.stringify(pm))
    } else {
      // Read and apply package manager preference
      const storedPM = localStorage.getItem('npmx-pm')
      // Parse the stored value (it's stored as a JSON string by useLocalStorage)
      if (storedPM) {
        try {
          const parsed = JSON.parse(storedPM)
          if (validPMs.has(parsed)) {
            pm = parsed
          }
        } catch {
          // If parsing fails, check if it's a plain string (legacy format)
          if (validPMs.has(storedPM)) {
            pm = storedPM as typeof pm
          }
        }
      }
    }

    // Set data attribute for CSS-based visibility
    document.documentElement.dataset.pm = pm

    document.documentElement.dataset.collapsed = settings.sidebar?.collapsed?.join(' ') ?? ''

    // Keyboard shortcuts (default: true)
    if (settings.keyboardShortcuts === false) {
      document.documentElement.dataset.kbdShortcuts = 'false'
    }

    // Code font ligatures (default: true)
    if (settings.codeLigatures === false) {
      document.documentElement.dataset.codeLigatures = 'false'
    }
  })
}
