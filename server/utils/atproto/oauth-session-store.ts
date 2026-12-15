import type { Session, SessionStore } from '@atproto/oauth-client'
import { restoreOAuthData, serializeOAuthData } from './dpop'

type SavedSession = ReturnType<typeof serializeOAuthData<Session>>

export class OAuthSessionStore implements SessionStore {
  constructor(private readonly storage: CacheAdapter) {}

  async get(did: string) {
    const session = await this.storage.get<SavedSession>(`sessions:${did}`)
    return session && restoreOAuthData(session)
  }

  async set(did: string, value: Session) {
    await this.storage.set(
      `sessions:${did}`,
      serializeOAuthData(value),
      CACHE_MAX_AGE_ONE_DAY * 179,
    )
  }

  async del(did: string) {
    await this.storage.delete(`sessions:${did}`)
  }
}
