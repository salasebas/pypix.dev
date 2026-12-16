import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ALL_ENV_VARS = [
  'CONTEXT',
  'AMPLIFY_ENVIRONMENT_NAME',
  'URL',
  'PULL_REQUEST',
  'REVIEW_ID',
  'BRANCH',
]

describe('getEnv', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  beforeEach(() => {
    for (const envVar of ALL_ENV_VARS) {
      vi.stubEnv(envVar, undefined)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns "dev" in development mode', async () => {
    const { getEnv } = await import('~~/config/env')
    const result = await getEnv(true)

    expect(result.env).toBe('dev')
  })

  it.each([
    ['preview', false, 'preview'],
    ['production', false, 'release'],
    ['preview', true, 'dev'],
  ] as const)(
    'resolves Amplify %s with development=%s',
    async (environment, development, expected) => {
      vi.stubEnv('AMPLIFY_ENVIRONMENT_NAME', environment)
      vi.stubEnv('URL', 'https://app.example.com')
      const { getEnv } = await import('~~/config/env')
      const result = await getEnv(development)
      expect(result.env).toBe(expected)
      expect(result.previewUrl).toBe(
        environment === 'preview' ? 'https://app.example.com' : undefined,
      )
      expect(result.productionUrl).toBe(
        environment === 'production' ? 'https://app.example.com' : undefined,
      )
    },
  )
})

describe('getPreviewUrl', () => {
  beforeEach(() => {
    // Reset consts evaluated at module init time
    vi.resetModules()
  })

  beforeEach(() => {
    for (const envVar of ALL_ENV_VARS) {
      vi.stubEnv(envVar, undefined)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns `undefined` if no known preview env is detected', async () => {
    const { getPreviewUrl } = await import('~~/config/env')

    expect(getPreviewUrl()).toBeUndefined()
  })

  it.each([['Netlify production', { CONTEXT: 'production', URL: 'https://prod.example.com' }]])(
    '%s environment returns `undefined`',
    async (_name, envVars) => {
      for (const [key, value] of Object.entries(envVars)) {
        vi.stubEnv(key, value)
      }
      const { getPreviewUrl } = await import('~~/config/env')

      expect(getPreviewUrl()).toBeUndefined()
    },
  )

  it.each([
    ['Netlify dev', { CONTEXT: 'dev', URL: 'https://dev.example.com' }, 'https://dev.example.com'],
    [
      'Netlify deploy-preview',
      {
        CONTEXT: 'deploy-preview',
        URL: 'https://preview.example.com',
      },
      'https://preview.example.com',
    ],
    [
      'Netlify branch-deploy',
      { CONTEXT: 'branch-deploy', URL: 'https://beta.example.com' },
      'https://beta.example.com',
    ],
    [
      'Netlify preview-server',
      {
        CONTEXT: 'preview-server',
        URL: 'https://my-feat--preview.example.com',
      },
      'https://my-feat--preview.example.com',
    ],
  ])('%s environment returns preview URL', async (_name, envVars, expectedUrl) => {
    for (const [key, value] of Object.entries(envVars)) {
      vi.stubEnv(key, value)
    }

    const { getPreviewUrl } = await import('~~/config/env')

    expect(getPreviewUrl()).toBe(expectedUrl)
  })
})

describe('getProductionUrl', () => {
  beforeEach(() => {
    // Reset consts evaluated at module init time
    vi.resetModules()
  })

  beforeEach(() => {
    for (const envVar of ALL_ENV_VARS) {
      vi.stubEnv(envVar, undefined)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns `undefined` if no known production env is detected', async () => {
    const { getProductionUrl } = await import('~~/config/env')

    expect(getProductionUrl()).toBeUndefined()
  })

  it.each([
    ['Netlify dev', { CONTEXT: 'dev', URL: 'https://dev.example.com' }],
    [
      'Netlify deploy-preview',
      {
        CONTEXT: 'deploy-preview',
        URL: 'https://preview.example.com',
      },
    ],
    ['Netlify branch-deploy', { CONTEXT: 'branch-deploy', URL: 'https://beta.example.com' }],
    [
      'Netlify preview-server',
      {
        CONTEXT: 'preview-server',
        URL: 'https://my-feat--preview.example.com',
      },
    ],
  ])('%s environment returns `undefined`', async (_name, envVars) => {
    for (const [key, value] of Object.entries(envVars)) {
      vi.stubEnv(key, value)
    }
    const { getProductionUrl } = await import('~~/config/env')

    expect(getProductionUrl()).toBeUndefined()
  })

  it.each([
    [
      'Netlify production',
      { CONTEXT: 'production', URL: 'https://prod.example.com' },
      'https://prod.example.com',
    ],
  ])('%s environment returns production URL', async (_name, envVars, expectedUrl) => {
    for (const [key, value] of Object.entries(envVars)) {
      vi.stubEnv(key, value)
    }
    const { getProductionUrl } = await import('~~/config/env')

    expect(getProductionUrl()).toBe(expectedUrl)
  })
})

describe('getVersion', () => {
  it('returns a valid semver string without a leading "v"', async () => {
    const { getVersion } = await import('~~/config/env')
    const result = await getVersion()

    expect(result).not.toMatch(/^v/)
    expect(result).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
