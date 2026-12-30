# Package navigation measurements

Each local Workers visit made 43 requests, down from 46. Two came off the direct and repeat loads. The third was the click after a hover. Origin traffic stayed the same. The sample does not establish a page speedup.

[Run the benchmark](../../bench/README.md) with the same routes and fixtures. The [baseline](https://github.com/salasebas/pypix.dev/commit/891e3479ae1c3371a5cde91039aa75451f79ae89) also identifies the starting point for [layout measurements](https://github.com/salasebas/pypix.dev/issues/19). The viewport was 1280 by 720 with a cold browser cache on the first load and warm fonts on repeat. This run measured network and server work only.

## Local Workers results

Five alternating runs per build used Chromium 160, Node 24.24.0, Nuxt 4.7.1 and Miniflare 5.20261216.0 on an Apple M5 Pro. The inputs were small, fixed PyPI and repository fixtures. The `requests` project was primed. The `django` project started in a fresh process with empty caches.

Each pair shows the baseline first. Counts and transfer sizes were stable across runs. CPU values are medians in milliseconds with ranges in brackets. Origin counts and decoded bytes were identical on both builds.

| Project  | Phase  | Browser requests | Origin calls | Origin bytes |   Browser bytes |            Local workerd CPU ms |
| -------- | ------ | ---------------: | -----------: | -----------: | --------------: | ------------------------------: |
| requests | Direct |          35 → 34 |            1 |          183 | 433506 → 432851 |       80 [70, 90] → 80 [60, 90] |
| requests | Idle   |            0 → 0 |            0 |            0 |           0 → 0 |                           0 → 0 |
| requests | Hover  |            2 → 2 |            1 |          719 |     1325 → 1377 |       20 [10, 30] → 20 [20, 30] |
| requests | Click  |            1 → 0 |            0 |            0 |         793 → 0 |                 10 [10, 20] → 0 |
| requests | Repeat |            8 → 7 |            0 |            0 |   19058 → 18457 |                30 → 20 [20, 30] |
| django   | Direct |          35 → 34 |            3 |         1517 | 433231 → 432555 | 140 [120, 200] → 190 [130, 190] |
| django   | Idle   |            0 → 0 |            0 |            0 |           0 → 0 |                           0 → 0 |
| django   | Hover  |            2 → 2 |            1 |          370 |     1285 → 1337 |       20 [20, 30] → 20 [10, 30] |
| django   | Click  |            1 → 0 |            0 |            0 |         753 → 0 |                 10 [10, 20] → 0 |
| django   | Repeat |            8 → 7 |            0 |            0 |   18783 → 18161 |       30 [30, 40] → 30 [30, 40] |

The click reused the prefetched response in Chromium. It saved a server request even when Nitro had cached the payload. macOS `ps` reports CPU in 10 ms increments for the `workerd` process alone. Its CPU includes static asset handling. Deployed [Worker CPU](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) remains unmeasured after the [Amplify migration](./amplify.md).

Cold Django showed the widest variation. Direct load time went from a median of 169 ms [150, 224] to 213 ms [151, 1037]. The CPU ranges overlap. End-of-phase RSS went from 173 MiB [172, 174] to 172 MiB [169, 174]. Neither result predicts production latency or peak memory.

Five alternating Node runs also removed three requests per visit, from 41 to 38. The click after hovering over 2.32.4 used 14.2 ms [11.8, 24.6] of Node CPU before and 0.2 ms [0.2, 0.4] after. Click time stayed near 55 ms. Static asset revalidation and compression differ between runtimes.

## Which changes helped

- **Initial payload.** With only [Nuxt's client extraction mode](https://nuxt.com/docs/4.x/getting-started/prerendering#payload-extraction), five runs removed one request per direct and repeat load. Client navigation still fetched JSON. This follows [npmx's approach](https://github.com/npmx-dev/npmx.dev/pull/3397) with the installed Nuxt option.
- **Prefetch.** [Next.js](https://nextjs.org/docs/app/guides/prefetching#hover-triggered-prefetch) and [npmx](https://github.com/npmx-dev/npmx.dev/pull/3444) defer speculative work until interaction. PyPix already uses [NuxtLink interaction prefetch](https://nuxt.com/docs/4.x/api/components/nuxt-link#custom-prefetch-triggers). Idle links did no work. A private 30-second browser lifetime lets the click reuse the hover response. Requests with cookies or authorization bypass the server payload cache.
- **Version selection.** Opening `/package/requests/versions?version=2.32.4` seeded the unqualified payload and a subsequent 2.32.5 request with 2.32.4. Both now return the correct selection. Package queries bypass shared storage except for Nuxt's payload build marker. [Ignoring all queries](https://github.com/npmx-dev/npmx.dev/pull/3437) would lose the selection.
- **Expensive sections.** Neither trace fetched dependency analysis, distributions or full release details. The PyPI overview already defers those details. No new request coordinator was needed.
- **Static shell.** The existing 8,978-byte fallback omitted the package title and refreshed without JavaScript. The Node code page for requests 2.32.5 returned 60,596 bytes and a release-specific title. File access already runs in the browser. A [shell rewrite](https://github.com/npmx-dev/npmx.dev/pull/3479) would discard that title and move metadata work to the client. The comparison covers HTML only.
- **Failed previews.** In a local publication simulation, two requests for a missing package image returned 404 with `no-cache`. The same URL returned a PNG immediately after the fixture appeared. A [negative cache](https://github.com/npmx-dev/npmx.dev/pull/3478) could save one lookup but would keep the next request stale until expiry. Both builds returned real 404s for missing packages and releases and served a package heading and description to a crawler. Keep immediate recovery.
