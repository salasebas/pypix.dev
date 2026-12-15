import { Redis } from '@upstash/redis'
import { OAuthStateStore } from './oauth-state-store'
import { OAuthSessionStore } from './oauth-session-store'
import { getOAuthLock } from './lock'
import { LocalCacheAdapter } from '../cache/local'
import { RedisCacheAdapter } from '../cache/redis'

const OAUTH_STORAGE_BASE = 'atproto:oauth'

type WorkerSecrets = {
  OAUTH_REDIS_REST_URL?: string
  OAUTH_REDIS_REST_TOKEN?: string
}

export function getOAuthRedis(worker?: WorkerSecrets) {
  if (worker) {
    const { OAUTH_REDIS_REST_URL: url, OAUTH_REDIS_REST_TOKEN: token } = worker
    if (!url || !token) {
      throw createError({ status: 503, message: 'OAuth storage is not configured' })
    }
    return new Redis({ url, token })
  }
  const { redisRestUrl: url, redisRestToken: token } = useRuntimeConfig().upstash
  if (!import.meta.dev && url && token) return new Redis({ url, token })
}

export function useOAuthStorage(worker?: WorkerSecrets) {
  const redis = getOAuthRedis(worker)
  const storage = redis
    ? new RedisCacheAdapter(redis, OAUTH_STORAGE_BASE)
    : new LocalCacheAdapter(OAUTH_STORAGE_BASE)
  return {
    stateStore: new OAuthStateStore(storage),
    sessionStore: new OAuthSessionStore(storage),
    requestLock: getOAuthLock(redis),
  }
}
