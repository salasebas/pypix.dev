# Verify the Cloudflare preview

Keep Vercel serving production until the [preview measurements](./cloudflare-measurements.md) include real traffic and authenticated sessions.

## Build and run locally

1. Use Node 24 and run `pnpm install --frozen-lockfile`.
2. Set `NUXT_IMAGE_PROXY_SECRET` in your shell before the build. Use the same value at runtime. Prerendered README images carry signatures from this key.
3. Run the following commands. Replace the example origin with the preview's HTTPS origin without a trailing slash.

```sh
export URL=https://preview.example.org
PULL_REQUEST=true NITRO_PRESET=cloudflare-module pnpm run build
pnpm exec wrangler deploy --dry-run --outdir .output/upload
node scripts/check-cloudflare.ts
pnpm exec wrangler dev --local
```

4. Check the canonical URL, title, README, and social image on `/package/requests`. Check `/package/sampleproject` twice without cookies. Expect an `X-PyPix-Cache` miss followed by a hit. Check that a nonexistent version returns HTTP 404.
5. Inspect the network panel during search and file browsing. Expect PyPI requests from browser workers. Check that no requests target `/_v/` or `/_vercel/`.

## Configure the preview

Use the Free plan. Give the preview its own secrets and Redis database. Use an ignored `.dev.vars` file locally and Wrangler secrets for the deployed Worker. Keep the session password and signing keys stable across instances.

| Setting                                          | Value                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `ASSETS`                                         | Wrangler binds `.output/public` to the same version as the Worker.           |
| `NUXT_APP_SECRET`                                | Random signing key of at least 32 characters for social images.              |
| `NUXT_IMAGE_PROXY_SECRET`                        | Independent random key shared with the build.                                |
| `NUXT_SESSION_PASSWORD`                          | Independent random key of at least 32 characters for session cookies.        |
| `NUXT_OAUTH_JWK_ONE`                             | Private JSON key from `pnpm run generate:jwk`. Publish only the public JWKS. |
| `OAUTH_REDIS_REST_URL`, `OAUTH_REDIS_REST_TOKEN` | Dedicated Upstash REST database with eviction off.                           |

[Upstash Free](https://upstash.com/pricing/redis) allows 250 MB, 10 GB monthly bandwidth, and 500,000 commands per month. Monitor all three. The database holds single-use OAuth state for 30 minutes and sessions for up to 179 days. A refresh lock expires after 60 seconds. A missing database prevents sign-in.

1. Check the account and the Worker name `pypix-preview` before running `pnpm exec wrangler deploy`. Keep production domains off this Worker.
2. Check `/oauth-client-metadata.json` and `/.well-known/jwks.json`. The callback must be `/api/auth/atproto` on the preview origin. Test two accounts in separate browser profiles. Verify sign-in, likes, logout, and token refresh across instances.
3. To opt into the daily preview refresh, set repository variables `CLOUDFLARE_PREVIEW_URL` and `CLOUDFLARE_ACCOUNT_ID`. Set secrets `CLOUDFLARE_PREVIEW_TOKEN` and `PREVIEW_IMAGE_PROXY_SECRET`. Match the image secret to the Worker. Scope the token to the preview account. Pull requests only build and check the upload.
4. Verify the scheduled run at 05:17 UTC. GitHub Actions runs the build with a 15-minute timeout. A failed build leaves the last deployment in place. Check the age of the deployed assets after each failure.

## Check freshness and quotas

[Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) serve matching paths first, including the home page, search, blog, and three package pages with their payloads. Check Worker invocation counts while requesting these URLs. The scheduled build refreshes requests, pip, and Flask.

The [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) is local to each data center. Each build starts a new namespace for HTML, payloads, and social images. Public pages stay fresh for 24 hours. A failed render with a server error can use the previous page for one more hour. A 404 or 410 removes both page entries. Requests with cookies, authorization, or a session header bypass the page cache.

PyPI metadata uses a separate namespace. The Worker checks project data after 24 hours and individual releases after five minutes. It keeps validators for one extra day. File requests check release metadata before reading an archive entry. README HTML uses the version and description hash for seven days. File entries use the release and digest for up to one year. Rotating the image signing key also changes the rendered content keys.

For an urgent deletion, remove the project from the prerender list if present. Bump the shared namespace in `server/storage/edge.ts` and rebuild. Deploy the Worker and assets together. This invalidates all shared PyPI data. An ordinary redeploy only replaces the build-specific entries. See the [cache measurements](./package-cache.md) before changing the static list.

Check the [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) in Workers Analytics. Track dynamic requests against 100,000 per day, CPU against 10 ms per request, and memory against 128 MB per isolate. Check cold SSR, image rendering, and the server archive fallback separately. Stop the rollout if these paths exceed the budget. The fallback caps compressed input at 2 MiB and expanded TAR data at 8 MiB. Browser limits are 32 MiB and 64 MiB.

## Cut over and roll back

1. After preview verification and approval, record the current DNS targets, TTLs, TLS settings, and Vercel deployment. Keep Vercel ISR and its credentials available.
2. Build for the production origin with `CONTEXT=production URL=https://pypix.dev` instead of the preview variables. Use separate production bindings and a production Worker name. Verify the certificate and OAuth callback before routing traffic.
3. Attach the production hostname to the verified Worker. Monitor errors, CPU, requests, cache hits, and Redis usage through at least one daily refresh. Configure the daily build for production before leaving static pages live.
4. If errors or usage rise, remove the Worker route and restore the saved DNS targets and Vercel deployment. Verify TLS, package pages, and sign-in. Separate session stores can require users to sign in again.
