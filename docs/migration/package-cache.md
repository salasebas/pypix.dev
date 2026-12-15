# Package cache measurements

Keep Vercel serving production. Cold package pages, social images, and source inspection still exceed the [10 ms Workers Free CPU budget](https://developers.cloudflare.com/workers/platform/limits/) in local simulations. A Worker cache hit still consumes a dynamic request. At 50,000 dynamic page visits with one payload request each, the site would use all 100,000 daily requests before APIs or images. This example is a capacity calculation. The sample cannot establish daily traffic or peak memory against the 128 MB isolate limit.

## Local comparison

The [paired samples](./cache-samples.csv) compare the parent of this change with the candidate. Both used Node 24 and Wrangler 4.173.1 on macOS. The [preview guide](./cloudflare.md) gives the build steps. A temporary wrapper counted Worker entries, outgoing fetches, decoded response bytes, and Cache API reads and hits. The client read each body. CPU sums local workerd process time in 10 ms increments and includes simulator overhead. Zero can mean less than one tick.

Run the routes in CSV order with an empty local store. The README and source rows follow the version page and share metadata. Source uses `src/requests/api.py` in requests 2.32.5. The payload and social image belong to sampleproject. The four concurrent peppercorn requests report maximum latency, aggregate counts and CPU, and bytes per response. Two cookie values bypassed the page cache. The next anonymous request hit it. These were synthetic sessions.

Advance the simulated clock 24 hours and two minutes and expire Cache API entries according to their stored TTL. PyPI returned 304 for all three conditional requests. The remaining 352 and 287 bytes came from repository lookups. Restart Wrangler against the same store with new build IDs to simulate a deploy. Both pages rendered again with no PyPI requests.

Separate runs started with an empty store for the README and source. The image followed the package page. Times are local CPU in milliseconds.

| Operation                                        | Before | After |
| ------------------------------------------------ | -----: | ----: |
| sampleproject HTML                               |    280 |   140 |
| requests 2.32.5 HTML                             |    120 |   120 |
| requests README                                  |    240 |   150 |
| Python source including archive and highlighting |    250 |   110 |
| sampleproject social image                       |    230 |   240 |
| Repeat social image                              |     30 |    10 |

Source inspection fetched 143,498 bytes instead of 327,490. A cold version page fetched an extra 8,981 bytes for the selected release's own description and files. Two independent Node runs of the highlighting utility with three fresh processes per revision gave median Python highlighting CPU of 187 and 33 ms. A separate profile warmed project metadata before the README. That step took 310 and 110 ms. Rendering the version page next took 130 and 110 ms. The candidate also loaded the historical README in that step.

Injected 503 and 429 responses after expiry served stale HTML. The next request during a 60-second retry delay made no upstream calls. After the stale window, a 503 reached the client. A successful fetch restored the page. A simulated deletion returned 404. A subsequent outage returned 503 for both HTML and payload.

## Hosted comparison

Cloudflare routed the version URLs to Phoenix. These are single first and repeat GET latencies in milliseconds. The baseline used version `6b6902a9` and the candidate used `c058df3e`. Neither received assigned traffic. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) do not expose logs to Wrangler Tail. Billed CPU, a second region, authenticated sessions, and representative traffic remain unverified.

| Route                      |     Before |     After |
| -------------------------- | ---------: | --------: |
| sampleproject              | 1,408 / 80 |  732 / 90 |
| requests 2.32.5            |  547 / 281 | 384 / 123 |
| requests README            |    67 / 89 |   85 / 64 |
| Python source              |   150 / 67 | 183 / 254 |
| sampleproject payload      |    99 / 52 |   67 / 61 |
| sampleproject social image |  442 / 515 | 769 / 188 |

The first payload changed from a miss to a hit. The image changed from disabled caching to a miss followed by a hit. Missing versions returned 404. Keep requests, pip, and Flask static for now. With route counts from real visits, rank projects by anonymous visits that would otherwise invoke the Worker. Compare the top three with the current three over the same week. Replace the list only if the measured savings justify the daily rebuild and delayed deletions.

## PyPI and browser search

The [JSON API](https://docs.pypi.org/api/json/) gives PyPI's selected latest version, description, and release details. The [Index API](https://docs.pypi.org/api/index-api/) lists distributions but does not select the latest release for this page. The project JSON still transfers historical files. The cache keeps dates and yank reasons for older versions. The browser requests full history, file listings, and charts separately. Explicit releases use their own JSON and refresh yanks and advisories independently of the project snapshot. A rendered page can still show yesterday's status.

The browser fetched 10,546,191 gzip bytes for 968,390 project names. The decoded index used 47,553,541 bytes and the compact names used 13,893,168. PyPI exposed the global serial through CORS and hid ETag and Retry-After. The browser handles HTTP validators. A separate serial check would include unrelated uploads.

Chromium 159 with iPhone 14 emulation replayed the same JSON locally. The catalog and index ran on the main thread for heap sampling. After garbage collection, retained heap grew by about 77 MB cold and 86 MB warm on both revisions. These figures exclude browser and worker overhead. Physical phone memory and peak usage remain unknown.
