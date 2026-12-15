import { createRequire } from 'node:module'
import process from 'node:process'
import { currentLocales } from './config/i18n'
import { isCI, isTest, provider } from 'std-env'

// Nitro traces npm aliases under the real package name. AT Protocol imports all three aliases.
const oauth = createRequire(import.meta.resolve('@atproto/oauth-client-node'))
const resolver = createRequire(oauth.resolve('@atproto-labs/handle-resolver-node'))
const fetchNode = createRequire(resolver.resolve('@atproto-labs/fetch-node'))
const undiciAliases = Object.fromEntries(
  ['undici_v6', 'undici_v7', 'undici_v8'].map(alias => {
    const { version } = fetchNode(`${alias}/package.json`)
    return [`.nitro/undici@${version}`, alias]
  }),
)

const hasSigningSecret = Boolean(process.env.NUXT_APP_SECRET || process.env.NUXT_IMAGE_PROXY_SECRET)
const isStorybook = process.env.STORYBOOK === 'true' || process.env.VITEST_STORYBOOK === 'true'

export default defineNuxtConfig({
  modules: [
    ...(isTest ? [] : ['@vercel/speed-insights']),
    '@unocss/nuxt',
    'nuxt-og-image',
    '@vercel/analytics',
    '@nuxtjs/html-validator',
    '@nuxt/scripts',
    '@nuxt/a11y',
    '@nuxt/test-utils',
    '@vite-pwa/nuxt',
    '@vueuse/nuxt',
    '@nuxtjs/i18n',
    '@nuxtjs/color-mode',
    ...(isStorybook ? [] : ['@nuxt/fonts']),
  ],

  $test: {
    debug: {
      hydration: true,
    },
  },

  colorMode: {
    preference: 'system',
    fallback: 'dark',
    dataValue: 'theme',
    storageKey: 'pypix-color-mode',
  },

  css: ['~/assets/main.css'],

  runtimeConfig: {
    sessionPassword: '',
    imageProxySecret: '',
    appSecret: process.env.NUXT_IMAGE_PROXY_SECRET || '',
    github: {
      orgToken: '',
    },
    oauthJwkOne: process.env.OAUTH_JWK_ONE || undefined,
    // Upstash Redis for distributed OAuth token refresh locking in production
    upstash: {
      redisRestUrl: process.env.UPSTASH_KV_REST_API_URL || process.env.KV_REST_API_URL || '',
      redisRestToken: process.env.UPSTASH_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN || '',
    },
    public: {},
  },

  devtools: { enabled: true },

  devServer: {
    // Used with atproto oauth
    // https://atproto.com/specs/oauth#localhost-client-development
    host: '127.0.0.1',
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en-US' },
      title: 'pypix',
      link: [
        {
          rel: 'search',
          type: 'application/opensearchdescription+xml',
          title: 'PyPI',
          href: '/opensearch.xml',
        },
      ],
    },
  },

  vue: {
    compilerOptions: {
      isCustomElement: tag => tag === 'search',
    },
  },

  site: {
    url: 'https://pypix.dev',
    name: 'pypix',
    description: 'A fast, modern browser for the PyPI registry',
  },

  router: {
    options: {
      scrollBehaviorType: 'smooth',
    },
  },

  routeRules: {
    // API routes
    '/api/**': { isr: 300 },
    '/api/pypi/package/**': {
      isr: { expiration: 86400, passQuery: true, allowQuery: ['version'] },
    },
    '/api/pypi/version/**': {
      isr: { expiration: 86400, passQuery: true, allowQuery: ['version'] },
    },
    '/api/pypi/timeline/**': {
      isr: {
        expiration: 86400,
        passQuery: true,
        allowQuery: ['offset', 'limit'],
      },
    },
    '/api/pypi/readme/markdown/**': { isr: 86400 },
    '/api/pypi/readme/**': { isr: 86400 },
    '/api/pypi/files/**': {
      isr: { expiration: 31536000, passQuery: true, allowQuery: ['filePreference'] },
    },
    '/api/pypi/file/**': {
      isr: { expiration: 31536000, passQuery: true, allowQuery: ['filePreference'] },
    },
    '/api/registry/badge/**': {
      isr: {
        expiration: 60 * 60 /* one hour */,
        passQuery: true,
        allowQuery: ['color', 'labelColor', 'label', 'name', 'style', 'value'],
      },
    },
    '/api/registry/image-proxy': {
      isr: {
        expiration: 60 * 60 /* one hour */,
        passQuery: true,
        allowQuery: ['url', 'sig'],
      },
    },
    '/api/registry/downloads/**': {
      isr: {
        expiration: 60 * 60 /* one hour */,
        passQuery: true,
        allowQuery: ['mode', 'filterOldVersions', 'filterThreshold', 'packages'],
      },
    },
    '/api/registry/timeline/**': {
      isr: {
        expiration: 300,
        passQuery: true,
        allowQuery: ['offset', 'limit'],
      },
    },
    '/api/registry/docs/**': { isr: true, cache: { maxAge: 365 * 24 * 60 * 60 } },
    '/api/registry/file/**': { isr: true, cache: { maxAge: 365 * 24 * 60 * 60 } },
    '/api/registry/provenance/**': { isr: true, cache: { maxAge: 365 * 24 * 60 * 60 } },
    '/api/registry/files/**': { isr: true, cache: { maxAge: 365 * 24 * 60 * 60 } },
    '/api/registry/package-meta/**': { isr: 300 },
    '/:pkg/.well-known/skills/**': { isr: 3600 },
    '/:scope/:pkg/.well-known/skills/**': { isr: 3600 },
    '/_avatar/**': { isr: 3600, proxy: 'https://www.gravatar.com/avatar/**' },
    '/opensearch.xml': { isr: true },
    '/oauth-client-metadata.json': { prerender: true },
    '/.well-known/jwks.json': { prerender: true },
    '/.well-known/site.standard.publication': { prerender: true },
    // never cache
    '/api/auth/**': { isr: false, cache: false },
    '/api/social/**': { isr: false, cache: false },
    '/api/leaderboard/likes': { isr: false, cache: false },
    '/api/atproto/bluesky-comments': {
      isr: {
        expiration: 60 * 60 /* one hour */,
        passQuery: true,
        allowQuery: ['uri'],
      },
      cache: { maxAge: 3600 },
    },
    '/api/atproto/bluesky-author-profiles': {
      isr: {
        expiration: 60 * 60 /* one hour */,
        passQuery: true,
        allowQuery: ['authors'],
      },
      cache: { maxAge: 3600 },
    },
    // pages
    '/leaderboard/likes': getISRConfig(900),
    '/package/**': getISRConfig(86400, { fallback: 'html' }),
    '/package/:name/_payload.json': getISRConfig(86400, { fallback: 'json' }),
    '/package/:name/v/:version/_payload.json': getISRConfig(86400, { fallback: 'json' }),
    '/package/:org/:name/_payload.json': getISRConfig(86400, { fallback: 'json' }),
    '/package/:org/:name/v/:version/_payload.json': getISRConfig(86400, { fallback: 'json' }),
    // infinite cache (versioned - doesn't change)
    '/package-code/**': {
      headers: { 'Cache-Control': 'public, s-maxage=31536000, stale-while-revalidate=31536000' },
    },
    '/package-docs/**': {
      headers: { 'Cache-Control': 'public, s-maxage=31536000, stale-while-revalidate=31536000' },
    },
    // static pages
    '/': { prerender: true },
    '/200.html': { prerender: true },
    '/about': { prerender: true },
    '/accessibility': { prerender: true },
    '/brand': { prerender: true },
    '/privacy': { prerender: true },
    '/search': { prerender: true },
    '/settings': { prerender: true },
    '/translation-status': { prerender: true },
    '/recharging': { prerender: true },
    '/pds': { isr: 86400 }, // revalidate daily
    '/blog/**': { prerender: true },
    // proxy for insights
    '/_v/script.js': {
      proxy: 'https://pypix.dev/_vercel/insights/script.js',
    },
    '/_v/view': { proxy: 'https://pypix.dev/_vercel/insights/view' },
    '/_v/event': { proxy: 'https://pypix.dev/_vercel/insights/event' },
    '/_v/session': { proxy: 'https://pypix.dev/_vercel/insights/session' },
    // lunaria status.json
    '/lunaria/status.json': {
      headers: {
        'Cache-Control': 'public, max-age=0, must-revalidate',
      },
    },
  },

  experimental: {
    defaults: { nuxtLink: { prefetchOn: { visibility: false, interaction: true } } },
    entryImportMap: false,
    typescriptPlugin: true,
    viteEnvironmentApi: !isStorybook,
    typedPages: true,
  },

  compatibilityDate: '2026-01-31',

  nitro: {
    devStorage: { 'cache:nuxt:payload': { driver: 'memory' } },
    externals: {
      traceAlias: undiciAliases,
      inline: [
        'shiki',
        '@shikijs/langs',
        '@shikijs/themes',
        '@shikijs/types',
        '@shikijs/engine-javascript',
        '@shikijs/core',
      ],
      external: ['@deno/doc'],
    },
    esbuild: {
      options: {
        target: 'es2024',
      },
    },
    rollupConfig: {
      output: {
        paths: {
          '@deno/doc': '@jsr/deno__doc',
        },
      },
    },
    // Storage configuration for local development
    // In production (Vercel), this is overridden by modules/cache.ts
    storage: {
      'fetch-cache': {
        driver: 'fsLite',
        base: './.cache/fetch',
      },
      'payload-cache': {
        driver: 'fsLite',
        base: './.cache/payload',
      },
      'atproto': {
        driver: 'fsLite',
        base: './.cache/atproto',
      },
    },
    typescript: {
      tsConfig: {
        include: ['../test/unit/server/**/*.ts'],
      },
    },
    replace: {
      'import.meta.test': isTest,
    },
  },

  fonts: {
    providers: {
      fontshare: false,
    },
    families: [
      {
        name: 'Geist',
        weights: ['400', '500', '600'],
        preload: true,
        global: true,
      },
      {
        name: 'Geist Mono',
        weights: ['400', '500'],
        preload: true,
        global: true,
      },
      {
        name: 'IBM Plex Sans Arabic',
        weights: ['400', '500', '600'],
        global: true,
        subsets: ['arabic'],
      },
    ],
  },

  htmlValidator: {
    enabled: !isCI || (provider !== 'vercel' && !!process.env.VALIDATE_HTML),
    options: {
      rules: { 'meta-refresh': 'off' },
    },
    failOnError: true,
  },

  ogImage: {
    enabled: !isStorybook,
    cacheMaxAgeSeconds: 60 * 60 * 24, // 1 day, download counts change daily
    security: {
      strict: hasSigningSecret,
      secret: hasSigningSecret ? undefined : false,
      // HMAC signing is sufficient; origin pinning blocks localhost e2e runs
      // and adds no meaningful security on top of signed URLs.
      restrictRuntimeImagesToOrigin: false,
    },
  },

  pwa: {
    // Disable service worker
    disable: true,
    pwaAssets: {
      disabled: isStorybook,
      config: false,
    },
    manifest: {
      name: 'pypix',
      short_name: 'pypix',
      description: 'A fast, modern browser for the PyPI registry',
      theme_color: '#0a0a0a',
      background_color: '#0a0a0a',
      icons: [
        {
          src: 'pwa-64x64.png',
          sizes: '64x64',
          type: 'image/png',
        },
        {
          src: 'pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: 'pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: 'maskable-icon-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
  },

  typescript: {
    tsConfig: {
      compilerOptions: {
        noUnusedLocals: true,
        allowImportingTsExtensions: true,
        paths: {
          '#cli/*': ['../cli/src/*'],
        },
      },
      include: ['../test/unit/app/**/*.ts'],
    },
    sharedTsConfig: {
      include: ['../test/unit/shared/**/*.ts'],
    },
    nodeTsConfig: {
      compilerOptions: {
        allowImportingTsExtensions: true,
        paths: {
          '#cli/*': ['../cli/src/*'],
          '#server/*': ['../server/*'],
          '#shared/*': ['../shared/*'],
        },
      },
      include: ['../*.ts', '../test/e2e/**/*.ts'],
    },
  },

  vite: {
    optimizeDeps: {
      include: [
        '@vueuse/core',
        '@vueuse/integrations/useFocusTrap',
        '@vueuse/integrations/useFocusTrap/component',
        'vue-data-ui/vue-ui-sparkline',
        'vue-data-ui/vue-ui-xy',
        'vue-data-ui/vue-ui-scatter',
        'vue-data-ui/vue-ui-horizontal-bar',
        'virtua/vue',
        'semver',
        'validate-npm-package-name',
        '@atproto/lex',
        'fast-npm-meta',
        '@floating-ui/vue',
        '@vue/devtools-core',
        '@vue/devtools-kit',
        '@vueuse/integrations/useFuse',
        'module-replacements',
        'vue-data-ui/utils',
        'vue-data-ui/vue-ui-pattern-seed',
      ],
    },
  },

  i18n: {
    locales: currentLocales,
    defaultLocale: 'en-US',
    strategy: 'no_prefix',
    detectBrowserLanguage: false,
    langDir: 'locales',
  },

  imports: {
    dirs: ['~/composables', '~/composables/*/*.ts'],
  },
})

interface ISRConfigOptions {
  fallback?: 'html' | 'json'
}
function getISRConfig(expirationSeconds: number, options: ISRConfigOptions = {}) {
  if (options.fallback) {
    return {
      isr: {
        expiration: expirationSeconds,
        fallback:
          options.fallback === 'html' ? 'spa.prerender-fallback.html' : 'payload-fallback.json',
        initialHeaders: options.fallback === 'json' ? { 'content-type': 'application/json' } : {},
      } as { expiration: number },
    }
  }
  return {
    isr: {
      expiration: expirationSeconds,
    },
  }
}
