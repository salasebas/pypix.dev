import { Redis } from '@upstash/redis'
import { OAuthStateStore } from './oauth-state-store'
import { OAuthSessionStore } from './oauth-session-store'
import { getOAuthLock } from './lock'
import { LocalCacheAdapter } from '../cache/local'
import { RedisCacheAdapter } from '../cache/redis'

const OAUTH_STORAGE_BASE = 'atproto:oauth'

export function getOAuthRedis() {
  const { redisRestUrl: url, redisRestToken: token } = useRuntimeConfig().upstash
  if (!import.meta.dev && url && token) return new Redis({ url, token })
  if (process.env.AMPLIFY_APP_NAME)
    throw createError({ status: 503, message: 'OAuth storage is not configured' })
}

export function useOAuthStorage() {
  const redis = getOAuthRedis()
  const storage = redis
    ? new RedisCacheAdapter(redis, OAUTH_STORAGE_BASE)
    : new LocalCacheAdapter(OAUTH_STORAGE_BASE)
  return {
    stateStore: new OAuthStateStore(storage),
    sessionStore: new OAuthSessionStore(storage),
    requestLock: getOAuthLock(redis),
  }
}
