import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { JoseKey } from '@atproto/jwk-jose'
import { createEvent } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getOAuthClient, loadJWKs } from '#server/utils/atproto/oauth'
import { useOAuthStorage } from '#server/utils/atproto/storage'
import { CACHE_MAX_AGE_ONE_DAY, CACHE_MAX_AGE_ONE_MINUTE } from '#shared/utils/constants'

const entries = new Map<string, string>()

vi.mock('#oauth/config', () => ({ clientUri: 'https://preview.example.com' }))

vi.mock('@upstash/redis', () => ({
  Redis: class {
    setex(key: string, _ttl: number, data: unknown) {
      entries.set(key, JSON.stringify(data))
    }
    get(key: string) {
      const value = entries.get(key)
      return value && JSON.parse(value)
    }
    getdel(key: string) {
      const value = this.get(key)
      this.del(key)
      return value
    }
    del(key: string) {
      entries.delete(key)
    }
  },
}))

const worker = {
  OAUTH_REDIS_REST_URL: 'https://redis.example.com',
  OAUTH_REDIS_REST_TOKEN: 'token-123',
}

function createWorkerEvent() {
  const request = new IncomingMessage(new Socket())
  const event = createEvent(request, new ServerResponse(request))
  event.context.cloudflare = { env: worker }
  return event
}

describe('OAuth storage across Worker instances', () => {
  beforeEach(() => {
    vi.stubGlobal('CACHE_MAX_AGE_ONE_MINUTE', CACHE_MAX_AGE_ONE_MINUTE)
    vi.stubGlobal('CACHE_MAX_AGE_ONE_DAY', CACHE_MAX_AGE_ONE_DAY)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    entries.clear()
  })

  it('publishes only the public signing key for the configured callback origin', async () => {
    const signingKey = await JoseKey.generate(['ES256'], 'test-signing-key')
    vi.stubGlobal('useRuntimeConfig', () => ({ oauthJwkOne: signingKey.privateJwk }))
    const client = await getOAuthClient(createWorkerEvent())
    const keys = await loadJWKs(createWorkerEvent())
    expect(client.clientMetadata.token_endpoint_auth_method).toBe('private_key_jwt')
    expect(client.clientMetadata.redirect_uris).toEqual([
      'https://preview.example.com/api/auth/atproto',
    ])
    expect(client.clientMetadata.jwks_uri).toBe('https://preview.example.com/.well-known/jwks.json')
    expect(keys?.publicJwks.keys).toEqual([signingKey.publicJwk])
    expect(keys?.publicJwks.keys[0]).not.toHaveProperty('d')
  })

  it('rejects a replay after the user denies authorization on another instance', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({}))
    const client = await getOAuthClient(createWorkerEvent())
    const dpopKey = await client.runtime.generateKey(['ES256'])
    const { verifier } = await client.runtime.generatePKCE()
    await useOAuthStorage(worker).stateStore.set('nonce', {
      iss: 'https://issuer.example',
      authMethod: { method: 'none' },
      dpopKey,
      verifier,
      appState: 'pending',
    })
    const params = new URLSearchParams({ state: 'nonce', error: 'access_denied' })
    const callback = await getOAuthClient(createWorkerEvent())
    await expect(callback.callback(params)).rejects.toMatchObject({ state: 'pending' })
    await expect(client.callback(params)).rejects.toThrow('Unknown authorization session')
  })

  it('allows one callback to recover the original DPoP key and verifier', async () => {
    const dpopKey = await JoseKey.generate(['ES256'])
    await useOAuthStorage(worker).stateStore.set('nonce', {
      iss: 'https://issuer.example',
      authMethod: { method: 'none' },
      dpopKey,
      verifier: 'verifier',
    })
    const callbacks = await Promise.all([
      useOAuthStorage(worker).stateStore.get('nonce'),
      useOAuthStorage(worker).stateStore.get('nonce'),
    ])
    const states = callbacks.filter(value => value !== undefined)
    expect(states).toHaveLength(1)
    const [state] = states
    expect(state?.verifier).toBe('verifier')
    expect(state?.dpopKey.privateJwk).toEqual(dpopKey.privateJwk)
  })

  it('isolates sessions by DID and shares sign-out with other instances', async () => {
    const first = useOAuthStorage(worker)
    const second = useOAuthStorage(worker)
    const did = 'did:web:alice.example'
    const dpopKey = await JoseKey.generate(['ES256'])
    await first.sessionStore.set(did, {
      authMethod: { method: 'none' },
      dpopKey,
      tokenSet: {
        iss: 'https://issuer.example',
        aud: 'https://alice.example',
        sub: did,
        scope: 'atproto',
        token_type: 'DPoP',
        access_token: 'access',
        refresh_token: 'refresh',
      },
    })
    expect(await second.sessionStore.get('did:web:bob.example')).toBeUndefined()
    const restored = await second.sessionStore.get(did)
    expect(restored?.tokenSet.refresh_token).toBe('refresh')
    expect(restored?.dpopKey.privateJwk).toEqual(dpopKey.privateJwk)
    await second.sessionStore.del(did)
    expect(await first.sessionStore.get(did)).toBeUndefined()
  })
})
