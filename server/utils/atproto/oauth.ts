import type {
  OAuthClientMetadata,
  OAuthRedirectUri,
  OAuthSession,
  WebUri,
} from '@atproto/oauth-client'
import { JoseKey } from '@atproto/jwk-jose'
import {
  AtprotoDohHandleResolver,
  isExpectedSessionError,
  Keyset,
  OAuthClient,
  oauthRedirectUriSchema,
  webUriSchema,
} from '@atproto/oauth-client'
import type { EventHandlerRequest, H3Event, SessionManager } from 'h3'
import { useOAuthStorage } from '#server/utils/atproto/storage'
import { LIKES_SCOPE, PROFILE_SCOPE } from '#shared/utils/constants'
import type { UserServerSession } from '#shared/types/userSession'
// @ts-expect-error virtual file from oauth module
import { clientUri } from '#oauth/config'

// TODO: If you add writing a new record you will need to add a scope for it
export const scope = `atproto ${LIKES_SCOPE} ${PROFILE_SCOPE}`

/**
 * Resolves a did to a handle via DoH or via the http website calls
 */
export const handleResolver = new AtprotoDohHandleResolver({
  dohEndpoint: 'https://cloudflare-dns.com/dns-query',
})

/**
 * Generates the OAuth client metadata. pkAlg is used to signify that the OAuth client is confidential
 */
export function getOauthClientMetadata(pkAlg: string | undefined = undefined): OAuthClientMetadata {
  const redirect_uri: OAuthRedirectUri = oauthRedirectUriSchema.parse(
    `${clientUri}/api/auth/atproto`,
  )

  const client_id =
    new URL(clientUri).hostname === '127.0.0.1'
      ? `http://localhost?redirect_uri=${encodeURIComponent(redirect_uri)}&scope=${encodeURIComponent(scope)}`
      : `${clientUri}/oauth-client-metadata.json`

  const jwks_uri: WebUri | undefined = pkAlg
    ? webUriSchema.parse(`${clientUri}/.well-known/jwks.json`)
    : undefined

  return {
    client_name: 'PyPix',
    client_id,
    client_uri: clientUri,
    logo_uri: webUriSchema.parse(`${clientUri}/logo-icon.svg`),
    scope,
    redirect_uris: [redirect_uri],
    grant_types: ['authorization_code', 'refresh_token'],
    application_type: 'web',
    dpop_bound_access_tokens: true,
    response_types: ['code'],
    subject_type: 'public',
    authorization_signed_response_alg: 'RS256',
    // confidential client values
    token_endpoint_auth_method: pkAlg ? 'private_key_jwt' : 'none',
    jwks_uri,
    token_endpoint_auth_signing_alg: pkAlg,
  }
}

type EventHandlerWithOAuthSession<T extends EventHandlerRequest, D> = (
  event: H3Event<T>,
  session: OAuthSession | undefined,
  serverSession: SessionManager,
) => Promise<D>

export async function getOAuthClient(event: H3Event): Promise<OAuthClient> {
  const { stateStore, sessionStore, requestLock } = useOAuthStorage(event.context.cloudflare?.env)
  const keyset = await loadJWKs(event)
  const pk = keyset?.findPrivateKey({ usage: 'sign' })
  const clientMetadata = getOauthClientMetadata(pk?.alg)

  return new OAuthClient({
    stateStore,
    sessionStore,
    clientMetadata,
    responseMode: 'query',
    runtimeImplementation: {
      requestLock,
      createKey: algorithms => JoseKey.generate(algorithms),
      getRandomValues: length => crypto.getRandomValues(new Uint8Array(length)),
      async digest(bytes, algorithm) {
        const name = algorithm.name.replace('sha', 'SHA-')
        return new Uint8Array(await crypto.subtle.digest(name, bytes))
      },
    },
    handleResolver,
    keyset,
  })
}

export async function loadJWKs(event: H3Event): Promise<Keyset | undefined> {
  const jwkOne = useRuntimeConfig(event).oauthJwkOne
  if (!jwkOne) return undefined

  const keys = await JoseKey.fromImportable(jwkOne)
  return new Keyset([keys])
}

async function getOAuthSession(event: H3Event): Promise<{
  oauthSession: OAuthSession | undefined
  serverSession: SessionManager<UserServerSession>
}> {
  const serverSession = await useServerSession(event)

  try {
    const currentSession = serverSession.data
    // TODO (jg): why can a session be `{}`?
    if (!currentSession || !currentSession.public?.did) {
      return { oauthSession: undefined, serverSession }
    }

    const oauthClient = await getOAuthClient(event)
    const oauthSession = await oauthClient.restore(currentSession.public.did)
    return { oauthSession, serverSession }
  } catch (error) {
    if (!isExpectedSessionError(error)) {
      throw createError({ status: 503, message: 'OAuth session temporarily unavailable' })
    }
    return { oauthSession: undefined, serverSession }
  }
}

/**
 * Throws if the logged in OAuth Session does not have the required scopes.
 * As we add new scopes we need to check if the client has the ability to use it.
 * If not need to let the client know to redirect the user to the PDS to upgrade their scopes.
 * @param oAuthSession - The current OAuth session from the event
 * @param requiredScopes - The required scope you are checking if you can use
 */
export async function throwOnMissingOAuthScope(oAuthSession: OAuthSession, requiredScopes: string) {
  const tokenInfo = await oAuthSession.getTokenInfo()
  if (!tokenInfo.scope.includes(requiredScopes)) {
    throw createError({
      status: 403,
      message: ERROR_NEED_REAUTH,
    })
  }
}

export function eventHandlerWithOAuthSession<T extends EventHandlerRequest, D>(
  handler: EventHandlerWithOAuthSession<T, D>,
) {
  return defineEventHandler(async event => {
    const { oauthSession, serverSession } = await getOAuthSession(event)
    const publicData = serverSession.data.public
    // User was authenticated at one point, but was not able to restore
    // the session to the PDS
    if (!oauthSession && publicData) {
      // cleans up our server side session store
      await serverSession.clear()
      throw createError({
        status: 401,
        message: 'User needs to re authenticate',
      })
    }

    return await handler(event, oauthSession, serverSession)
  })
}
