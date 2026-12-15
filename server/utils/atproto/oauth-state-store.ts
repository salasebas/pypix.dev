import type { InternalStateData, StateStore } from '@atproto/oauth-client'
import { restoreOAuthData, serializeOAuthData } from './dpop'

type SavedState = ReturnType<typeof serializeOAuthData<InternalStateData>>

export class OAuthStateStore implements StateStore {
  constructor(
    private readonly storage: CacheAdapter & {
      take<T>(key: string): Promise<T | undefined>
    },
  ) {}

  async get(key: string) {
    const state = await this.storage.take<SavedState>(`state:${key}`)
    return state && restoreOAuthData(state)
  }

  async set(key: string, value: InternalStateData) {
    await this.storage.set(`state:${key}`, serializeOAuthData(value), CACHE_MAX_AGE_ONE_MINUTE * 30)
  }

  async del(key: string) {
    await this.storage.delete(`state:${key}`)
  }
}
