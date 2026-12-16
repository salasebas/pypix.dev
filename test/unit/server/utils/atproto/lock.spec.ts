import { execFileSync } from 'node:child_process'
import { requestLocalLock } from '@atproto/oauth-client'
import { createError } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getOAuthLock } from '#server/utils/atproto/lock'
import { getOAuthRedis } from '#server/utils/atproto/storage'

const mockRedisSet = vi.fn()
const mockRedisEval = vi.fn()

vi.mock('@upstash/redis', () => ({
  Redis: class {
    set = mockRedisSet
    eval = mockRedisEval
  },
}))

function getUpstashLock() {
  vi.stubGlobal('useRuntimeConfig', () => ({
    upstash: { redisRestUrl: 'https://redis.example.com', redisRestToken: 'token-123' },
  }))
  return getOAuthLock(getOAuthRedis())
}

describe('lock', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('createError', createError)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each([
    { redisRestUrl: '', redisRestToken: '' },
    { redisRestUrl: 'https://redis.example.com', redisRestToken: '' },
    { redisRestUrl: '', redisRestToken: 'token-123' },
  ])('returns local lock outside Amplify with incomplete configuration %o', upstash => {
    vi.stubGlobal('useRuntimeConfig', () => ({ upstash }))
    expect(getOAuthLock(getOAuthRedis())).toBe(requestLocalLock)
  })

  it('returns a distributed lock for a configured deployment', () => {
    vi.stubGlobal('useRuntimeConfig', () => ({
      upstash: { redisRestUrl: 'https://redis.example.com', redisRestToken: 'token-123' },
    }))
    expect(getOAuthLock(getOAuthRedis())).not.toBe(requestLocalLock)
  })

  it('refuses to store credentials locally on Amplify', () => {
    vi.stubEnv('AMPLIFY_APP_NAME', 'preview')
    vi.stubGlobal('useRuntimeConfig', () => ({ upstash: {} }))
    expect(() => getOAuthRedis()).toThrow('OAuth storage is not configured')
  })

  it('acquires the lock and releases only its own lease atomically', async () => {
    mockRedisSet.mockResolvedValueOnce('OK')
    const result = await getUpstashLock()('test-key', () => 'hello')
    expect(result).toBe('hello')
    expect(mockRedisSet).toHaveBeenCalledOnce()
    expect(mockRedisSet).toHaveBeenCalledWith('oauth:lock:test-key', expect.any(String), {
      nx: true,
      ex: 60,
    })
    expect(mockRedisEval).toHaveBeenCalledWith(
      expect.any(String),
      ['oauth:lock:test-key'],
      [mockRedisSet.mock.calls[0]?.[1]],
    )
  })

  it('retries if the first attempt fails', async () => {
    mockRedisSet.mockResolvedValueOnce(null).mockResolvedValueOnce('OK')
    const result = await getUpstashLock()('retry-key', () => 42)
    expect(result).toBe(42)
    expect(mockRedisSet).toHaveBeenCalledTimes(2)
    expect(mockRedisEval).toHaveBeenCalledOnce()
  })

  it('never refreshes a token without a lock under contention', async () => {
    vi.useFakeTimers()
    mockRedisSet.mockResolvedValue(null)
    const refresh = vi.fn()
    await Promise.all([
      expect(getUpstashLock()('busy', refresh)).rejects.toThrow('OAuth session is busy'),
      vi.runAllTimersAsync(),
    ])
    expect(refresh).not.toHaveBeenCalled()
    expect(mockRedisEval).not.toHaveBeenCalled()
  })

  it.runIf(process.env.TEST_REDIS_SOCKET)(
    'releases its own lease but preserves a replacement lease in Redis',
    async () => {
      const socket = process.env.TEST_REDIS_SOCKET!
      const redis = (...args: string[]) =>
        execFileSync('redis-cli', ['-s', socket, '--raw', ...args], { encoding: 'utf8' }).trim()
      mockRedisSet.mockImplementation((key, owner) => redis('SET', key, owner, 'NX', 'EX', '60'))
      mockRedisEval.mockImplementation((script, keys, args) =>
        redis('EVAL', script, '1', ...keys, ...args),
      )
      const lock = getUpstashLock()
      const id = crypto.randomUUID()
      const key = `oauth:lock:${id}`
      await lock(id, () => expect(redis('GET', key)).toBeTruthy())
      expect(redis('EXISTS', key)).toBe('0')
      await lock(id, () => redis('SET', key, 'replacement', 'EX', '60'))
      expect(redis('GET', key)).toBe('replacement')
    },
  )

  it('does not issue a second delete if ownership changed', async () => {
    mockRedisSet.mockResolvedValueOnce('OK')
    mockRedisEval.mockResolvedValueOnce(0)
    await getUpstashLock()('stolen-key', () => 'done')
    expect(mockRedisEval).toHaveBeenCalledOnce()
  })

  it('releases the lock even if the operation throws', async () => {
    mockRedisSet.mockResolvedValueOnce('OK')
    await expect(
      getUpstashLock()('error-key', () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(mockRedisEval).toHaveBeenCalledOnce()
  })

  it('holds the lock until async work finishes', async () => {
    mockRedisSet.mockResolvedValueOnce('OK')
    const result = await getUpstashLock()('async-key', async () => {
      await Promise.resolve()
      expect(mockRedisEval).not.toHaveBeenCalled()
      return 'async-result'
    })
    expect(result).toBe('async-result')
  })
})
