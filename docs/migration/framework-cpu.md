# README SSR benchmarks

This reference branch contains only benchmarks and results. To reproduce them, start on a temporary local branch from this PR and merge the [application changes in #11](https://github.com/salasebas/pypix.dev/pull/11). Without that step, both Shiki variants load the original implementation. Keep the local merge out of both PRs.

```sh
git switch -c local/readme-comparison
git fetch origin refs/pull/11/head
git merge --no-edit FETCH_HEAD
```

Run the [framework comparison](../../scripts/package-cpu/matrix.ts) from the repository root on macOS. The recorded run used Node 24.24.0 on an Apple M5 Pro. Use the root lockfile for Nuxt. Each of the other six directories has an isolated lockfile.

```sh
pnpm install --frozen-lockfile
for app in astro next react preact svelte svelte-vite
do
	(cd "scripts/package-cpu/$app" && pnpm --ignore-workspace install --frozen-lockfile --ignore-scripts)
done
node scripts/package-cpu/matrix.ts > docs/migration/framework-cpu.csv
```

Pass framework names to select a subset. For a smoke test, run `ROUNDS=1 REQUESTS=10 node scripts/package-cpu/matrix.ts svelte-vite svelte`. The command rebuilds the selected projects. Rebuild Nuxt and Astro with the [two-framework instructions](./readme-cpu.md) before running that older benchmark again.

## Read the results

The [CSV](./framework-cpu.csv) reports milliseconds. Each profile uses five new processes per runtime mode and three production builds. The runner executes all default profiles first. It retains disk caches between runs. The second pass may benefit from earlier builds. The p95 of three or five runs is the maximum. Use the 300-request percentiles for steady traffic.

- `dev` runs the development server. `start` runs the production build. `first` measures process launch through the first complete valid response, including retries every 10 ms until the server accepts connections.
- `warm` uses the prepared README. `miss` parses the project JSON and runs Markdown, Shiki, sanitization and devalue again. Shiki and its Python grammar are already loaded. Six warmups precede each batch of 60 sequential requests. The client reads the full response and checks the sanitized content, payload and single upstream call.
- `warm-cpu` and `miss-cpu` measure the server process group with macOS `ps`. Each sample divides the change in cumulative CPU time by 60. The 10 ms clock gives about 0.17 ms resolution per batch average. Child processes that exit during a batch can escape accounting. Treat small differences as noise.
- `readme-cpu` measures the shared local fixture service during processing with `process.cpuUsage()`. The fixture runs in the driver process, outside the server group. Wall times include loopback HTTP. The matrix excludes internet latency, the browser, hot update latency, full PyPix plugins and billed CPU. See the [stage comparison](./readme-cpu.csv) for first-use Shiki costs and a memory-only HTML hit.

## Profiles

Every server requests the same fixture over HTTP on each render. All use the same Python example, sanitized HTML and serialized data. Framework shells and hydration markers vary. The three direct Vite servers build only an SSR entry. The full frameworks also handle routing and framework-specific output. The development measurements cover HTTP requests, with no browser attached.

| Project         | Changes in the fast profile                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nuxt 4.7.1      | Disable DevTools, warm the Vue entry, enable the Vite Environment API and parallel builds. Omit framework scripts in production.                 |
| Astro 7.5.1     | Disable the development toolbar, warm the route and turn off streaming in the Node adapter.                                                      |
| Next.js 16.5.1  | Enable React Compiler and its experimental Rust implementation in Turbopack. Both profiles use dynamic rendering and bypass the HMR fetch cache. |
| React 19.3.1    | Warm the Vite SSR entry, minify with Oxc and render static markup in production.                                                                 |
| Preact 11.3.0   | Warm the Vite entry, bundle Preact and its renderer and minify with Oxc.                                                                         |
| Svelte 5.61.0   | Warm the Vite entry, bundle SSR dependencies and minify with Oxc.                                                                                |
| SvelteKit 3.5.3 | Warm the route and disable client rendering in production.                                                                                       |

The fast profile tests combinations. A faster run cannot isolate one flag's contribution. Static markup and omitted client scripts fit this read-only section. Keep hydration for interactive package controls.

The configuration references are [Nuxt](https://nuxt.com/docs/4.x/api/nuxt-config), [Astro Node](https://docs.astro.build/en/guides/integrations-guide/node/), [Turbopack](https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopackRustReactCompiler), [Vite warmup](https://vite.dev/config/server-options#server-warmup), [Vite SSR](https://vite.dev/config/ssr-options#ssr-noexternal), [React static markup](https://react.dev/reference/react-dom/server/renderToStaticMarkup) and [SvelteKit page options](https://svelte.dev/docs/kit/page-options#csr).

## Check for order effects

Run `node scripts/package-cpu/matrix.ts --paired > docs/migration/framework-paired.csv` for the [paired comparison](./framework-paired.csv). Each project runs both profiles four times. The starting profile alternates each round. Each production launch follows a build of that profile. There are 240 measurements per request state and four samples for startup, CPU and build. Prefer this pass when comparing the two configurations of a project. Other system activity can still change timings.

## Verify the application changes

These commands exercise local fixtures independently of the framework comparison.

```sh
STORYBOOK=true pnpm test:unit test/unit/server/utils/pypi-files.spec.ts test/unit/server/utils/repo-cache.spec.ts --coverage.enabled=false
STORYBOOK=true pnpm test:nuxt test/nuxt/pages/PackageVersionsPage.spec.ts test/nuxt/components/OgImagePackage.spec.ts --coverage.enabled=false
node --test test/repo-cache.test.ts
```

| Flow                                            | Earlier calls | Current calls |
| ----------------------------------------------- | ------------: | ------------: |
| Versions route, package and README requests     |             3 |             1 |
| Prefetch and copy Markdown                      |             2 |             1 |
| Distribution for tree and two files             |             3 |             1 |
| Repository origin across two Worker instances   |             2 |             1 |
| npm download history across three social images |             3 |             0 |

The versions route reuses full package history. The copy action joins a pending request or uses a successful result. The fallback file APIs retain one extracted archive per instance, up to 8 MiB of TAR data plus the index. A different distribution replaces it. Simultaneous cold requests can still download separately.

The repository test builds minimal Nitro Workers with the application storage configuration. It compares the previous per-instance LRU with an edge mount for public repository metadata. It simulates the origin, Cache API and clock. The test covers authorization bypass and refresh after three hours. Real edge retention and cross-region behavior remain unmeasured.

Social images omit npm counts, charts and documentation symbols that can belong to a different project. The code image requests the PyPI distribution tree in place of the npm tree on jsDelivr. That replacement can require an archive download on a cold miss.
