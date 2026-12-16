# README server rendering

This reference branch contains only benchmarks and results. To reproduce them, start on a temporary local branch from this PR and merge the [application changes in #11](https://github.com/salasebas/pypix.dev/pull/11). Without that step, both Shiki variants load the original implementation. Keep the local merge out of both PRs.

```sh
git switch -c local/readme-comparison
git fetch origin refs/pull/11/head
git merge --no-edit FETCH_HEAD
```

Keep Nuxt for the package page. Astro rendered the isolated section faster, but the median CPU difference fell to 1.9 ms when the measurement included startup and the first Python README. The [stage results](./readme-cpu.csv) cover only the README. They cannot predict whole-page savings or billed CPU.

## Reproduce the comparison

Use Node 24.24.0 and a checkout with commit `9d1a7a90` available. Run the commands from the repository root. The root uses pnpm 10.34.10. The isolated Astro project used pnpm 12.29.0.

```sh
pnpm install --frozen-lockfile
pnpm exec nuxt build scripts/package-cpu/nuxt
(
	cd scripts/package-cpu/astro
	pnpm --ignore-workspace install --frozen-lockfile --ignore-scripts
	ASTRO_TELEMETRY_DISABLED=1 pnpm --ignore-workspace exec astro build
)
node scripts/package-cpu/run.ts > docs/migration/readme-cpu.csv
node scripts/package-cpu/run.ts --profile
```

Open the eight files in `.cache/*.cpuprofile` in a CPU profile viewer. The separate profile pass uses a 100 μs sampling interval. Exclude its timings from the results. The profiles show module compilation and Marked on both paths. Python adds Shiki scanning and Oniguruma pattern conversion. The [Shiki engine guide](https://shiki.style/guide/regex-engines) describes precompiled grammars. Version 4.6.1 changed the tokens inside a quoted URL and an interpolated Python string in this sample. Keep the existing grammar.

## Measurement boundaries

Each variant ran in 24 fresh Node processes on an Apple M5 Pro. The runner rotates their order, then reports nearest-rank p50 and p95. CPU adds process user and system time across threads. Wall time uses the monotonic clock. Background compilation can make CPU exceed wall time. Percentiles of individual stages do not add up to total percentiles.

Both builds render the same section through a Node HTTP listener. [Astro middleware](https://docs.astro.build/en/guides/integrations-guide/node/) receives locals. [Nuxt](https://nuxt.com/docs/4.x/api/composables/use-request-event) reads the request. The shared Node process for each sample runs PyPix's real README renderer before SSR. The frameworks receive sanitized HTML and the same devalue payload. The runner validates the section digest across builds and revisions, including the payload. Framework shells differ. The comparison excludes client hydration, page plugins, and the rest of the package page.

The text case uses the requests fixture unchanged. The Python case adds one fenced example and an unsafe script. The runner checks highlighting and script removal. The original variant loads the Shiki module from the reference commit. All other processing uses the checkout. Node loader hooks add timing probes to the README renderer in memory.

| Stage         | Work included                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------- |
| imports       | Application module loading, TypeScript stripping, hooks, and listener setup after the runner starts |
| http          | First fetch and body read from a separate local fixture process with a 20 ms delay                  |
| json          | Parsing the fixture                                                                                 |
| readme        | Markdown, grammar setup, highlighting, and sanitization                                             |
| markdown      | Remaining README work after subtracting grammar, highlight, and sanitize per sample                 |
| cold          | First request after imports with empty caches                                                       |
| startup+first | Imports and cold request together                                                                   |
| warm.render   | Serialization and SSR with the processed README retained after five warmups                         |
| loopback      | Warm HTTP control that returns the saved response bytes                                             |
| html          | Mean cost per in-memory lookup and buffer copy over 1,000 hits per process                          |

SSR includes the local client, server, and body read. The warm control gives a transport reference. Do not subtract it from cold timings. The HTML hit excludes HTTP and edge storage. No Wrangler or workerd process ran here. The [earlier cache samples](./cache-samples.csv) include simulator work and use 10 ms CPU ticks. Keep those measurements separate. The fixture delay does not estimate PyPI latency.

## Effect of loading Shiki on demand

Nuxt startup plus first response used 162.7 ms median CPU for text before the change and 147.8 ms after it. The p95 stayed near 200.5 ms. For Python, the median moved from 205.8 to 208.3 ms. Grammar setup now pays the deferred import cost. A running process that has yet to highlight code can take longer on its first Python request. The change benefits processes that skip highlighting. A bundled Worker can load modules differently.

## Other repeated work

The [cache study](./package-cache.md) recorded one repository request per page after a deploy, with 352 and 287 bytes respectively. Workers use a 2 MiB in-process fetch cache. The edge adapter shares PyPI metadata, README, tree, and file keys across builds. Vercel configures a runtime fetch cache when `RUNTIME_CACHE` is enabled. The deployed setting remains unknown.

The fallback tree and source APIs each downloaded 134,517 bytes. The browser worker already shares the archive. The versions route also runs parent package and README setup before displaying the history child. Copying Markdown calls the fetch function again after prefetch. Social images request npm download history for a PyPI name, which can describe an unrelated project. These paths were outside the measured section.
