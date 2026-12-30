# Measure package visits

Use Node 24 and pnpm 10.34.10 from the repository root. Start with the default Nitro server.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm run build
mkdir -p .cache/bench
pnpm --silent run bench --check --runs 5 > .cache/bench/node.jsonl
pnpm --silent run bench:report < .cache/bench/node.jsonl
```

The optional Workers run uses macOS `ps` for subsecond CPU samples. Install the simulator in this directory only. The build replaces `.output`, so save any earlier build you want to compare first.

```sh
npm install --prefix bench --no-save --ignore-scripts miniflare@5.20261216.0
pnpm run bench:build:worker
pnpm --silent run bench --check --runs 5 > .cache/bench/worker.jsonl
pnpm --silent run bench:report < .cache/bench/worker.jsonl
```

## Compare revisions

Build each revision in its own directory with the same preset. For the Workers baseline at `891e3479`, run these commands from the current checkout. The temporary copy needs its own dependencies and Nuxt build cache.

```sh
before=$(mktemp -d)
git archive 891e3479 | tar -x -C "$before"
mkdir "$before/bench"
cp bench/build-worker.mjs "$before/bench/"
(cd "$before" && pnpm install --frozen-lockfile && NODE_ENV=production node bench/build-worker.mjs)
pnpm run bench:build:worker
```

Pass both directories to alternate builds in each run. Omit `--check` when the baseline still makes duplicate requests.

```sh
pnpm --silent run bench --runs 5 "$before/.output" .output > .cache/bench/pair.jsonl
pnpm --silent run bench:report < .cache/bench/pair.jsonl
```

Only use results from a successful command. Each line records one phase. The report shows medians with the minimum and maximum in brackets. Check the run counts before comparing builds.

## What the benchmark measures

Each project starts with a new server and Chromium context. The server reads fixed [origin responses](../test/fixtures/) through the normal application caches. Chromium keeps its HTTP cache and blocks service workers. The benchmark primes the `requests` HTML once, then navigates to 2.32.4. It starts `django` cold and selects 5.2.8.

| Phase       | Action                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------- |
| direct      | Open the package, check the server HTML and wait for the release link and README control. |
| idle        | Scroll the release link into view and leave it untouched for one second.                  |
| interaction | Hover over the link.                                                                      |
| navigation  | Click and verify the selected release without a document reload.                          |
| repeat      | Reopen the original URL in the same browser context.                                      |

`--check` expects no uncached same-origin browser requests while idle and exactly one payload request, on hover. A failed request, incomplete transfer, missing fixture or page error fails the run.

- `readyMs` times the action above. `wallMs` includes another 350 ms to catch late requests.
- `requests` lists same-origin responses outside the browser cache, including static assets. `bytes` sums Chromium's encoded network transfers. `origins` lists outbound server fetches and decoded fixture bytes.
- `cpuMs` measures server process CPU during the phase. `rssBytes` samples resident memory at the end. Neither includes Chromium.
- The Workers build uses memory for the two filesystem caches. Local `workerd` includes asset routing and simulator overhead. A zero can mean less than one 10 ms tick. Use [Cloudflare metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) for deployed CPU. The simulator cannot establish billed CPU or isolate memory.

See [the comparison for issue 17](../docs/migration/navigation-measurements.md).
