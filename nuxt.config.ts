import process from 'node:process'
import { getPreviewUrl, getProductionUrl, isProduction } from './config/env'
import { currentLocales } from './config/i18n'
import { isCI, isTest } from 'std-env'

const amplify = process.env.NITRO_PRESET === '@aws-amplifygen3/adapter-nuxt/nitro.config'
const hasSigningSecret = Boolean(process.env.NUXT_APP_SECRET || process.env.NUXT_IMAGE_PROXY_SECRET)
const isStorybook = process.env.STORYBOOK === 'true' || process.env.VITEST_STORYBOOK === 'true'

export default defineNuxtConfig({
  modules: [
    '@unocss/nuxt',
    'nuxt-og-image',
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
    loginDisabled: amplify && !isProduction,
    sessionPassword: '',
    imageProxySecret: '',
    appSecret: process.env.NUXT_IMAGE_PROXY_SECRET || '',
    github: {
      orgToken: '',
    },
    oauthJwkOne: process.env.OAUTH_JWK_ONE || undefined,
    // Upstash Redis for distributed OAuth token refresh locking in production
    upstash: {
      redisRestUrl: process.env.UPSTASH_KV_REST_API_URL || '',
      redisRestToken: process.env.UPSTASH_KV_REST_API_TOKEN || '',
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
    url: getPreviewUrl() || getProductionUrl() || 'https://pypix.dev',
    name: 'pypix',
    description: 'A fast, modern browser for the PyPI registry',
  },

  router: {
    options: {
      scrollBehaviorType: 'smooth',
    },
  },

  routeRules: {
    '/extra/moon-dark.png': { redirect: '/extra/moon-dark.webp' },
    '/extra/moon-light.png': { redirect: '/extra/moon-light.webp' },
    '/api/pypi/search': { redirect: { to: '/search', statusCode: 308 } },
    '/api/opensearch/suggestions': { redirect: { to: '/search', statusCode: 308 } },
    // API routes
    '/api/**': { isr: 300 },
    '/api/pypi/package/**': { isr: 86400 },
    '/api/pypi/version/**': { isr: 86400 },
    '/api/pypi/timeline/**': { isr: 86400 },
    '/api/pypi/readme/markdown/**': { isr: 86400 },
    '/api/pypi/readme/**': { isr: 86400 },
    '/api/pypi/files/**': { isr: 86400 },
    '/api/pypi/file/**': { isr: 86400 },
    '/api/registry/badge/**': { isr: 60 * 60 },
    '/api/registry/image-proxy': { isr: 60 * 60 },
    '/api/registry/downloads/**': { isr: 60 * 60 },
    '/api/registry/timeline/**': { isr: 300 },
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
    '/api/auth/**': { isr: false, cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/api/social/**': {
      isr: false,
      cache: false,
      headers: { 'Cache-Control': 'private, no-store' },
    },
    '/api/leaderboard/likes': { isr: false, cache: false },
    '/api/atproto/bluesky-comments': {
      isr: 60 * 60,
      cache: { maxAge: 3600 },
    },
    '/api/atproto/bluesky-author-profiles': {
      isr: 60 * 60,
      cache: { maxAge: 3600 },
    },
    // pages
    '/leaderboard/likes': { isr: 900 },
    '/package/**': { isr: 86400 },
    '/package/:name/_payload.json': { isr: 86400 },
    '/package/:name/v/:version/_payload.json': { isr: 86400 },
    '/package/:org/:name/_payload.json': { isr: 86400 },
    '/package/:org/:name/v/:version/_payload.json': { isr: 86400 },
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
    ...(amplify ? { serveStatic: false } : {}),
    devStorage: {
      'cache:nuxt:payload': { driver: 'memory' },
    },
    externals: {
      inline: [
        'sanitize-html',
        'htmlparser2',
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
    storage: {
      'fetch-cache': {
        driver: 'fsLite',
        base: amplify ? '/tmp/pypix/fetch' : './.cache/fetch',
      },
      'payload-cache': {
        driver: 'fsLite',
        base: amplify ? '/tmp/pypix/payload' : './.cache/payload',
      },
      'atproto': {
        driver: 'fsLite',
        base: amplify ? '/tmp/pypix/atproto' : './.cache/atproto',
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
    enabled: !isCI || !!process.env.VALIDATE_HTML,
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
