import { requestLocalLock, type RuntimeLock } from '@atproto/oauth-client'
import type { Redis } from '@upstash/redis'

const RELEASE_LOCK = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`

export function getOAuthLock(redis: Redis | undefined): RuntimeLock {
  if (!redis) return requestLocalLock

  return async (key, fn) => {
    const lockKey = `oauth:lock:${key}`
    const owner = crypto.randomUUID()
    for (const delay of [0, 100, 200, 400, 800, 1600]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
      const acquired = await redis.set(lockKey, owner, { nx: true, ex: 60 })
      if (!acquired) continue
      try {
        return await fn()
      } finally {
        await redis.eval(RELEASE_LOCK, [lockKey], [owner])
      }
    }
    throw new Error('OAuth session is busy')
  }
}
