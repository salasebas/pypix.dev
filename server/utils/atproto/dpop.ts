import { JoseKey } from '@atproto/jwk-jose'
import type { Key, Jwk } from '@atproto/oauth-client'

export function serializeOAuthData<T extends { dpopKey: Key }>({ dpopKey, ...data }: T) {
  const dpopJwk = dpopKey.privateJwk
  if (!dpopJwk) throw new Error('Missing private DPoP key')
  return { ...data, dpopJwk }
}

export async function restoreOAuthData<T extends { dpopJwk: Jwk }>({ dpopJwk, ...data }: T) {
  return { ...data, dpopKey: await JoseKey.fromJWK(dpopJwk) }
}
