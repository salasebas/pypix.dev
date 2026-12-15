# Local Cloudflare preview measurements

These December 2026 samples compare commit `7549f97d` with the Workers preview. They do not establish the cost of production traffic.

## Build output

Both builds used Node 24 and the frozen pnpm lockfile. The Vercel build used `NITRO_PRESET=vercel pnpm run build`. The [preview guide](./cloudflare.md) lists the Workers commands.

| Output                          |     Vercel |    Workers |
| ------------------------------- | ---------: | ---------: |
| Static files                    |        246 |        257 |
| Static bytes                    | 19,864,246 | 14,302,042 |
| JavaScript bytes under `_nuxt`  |  2,077,525 |  2,353,399 |
| Largest asset in bytes          |  2,661,916 |  2,181,138 |
| Five generated avatars in bytes |  5,258,395 |    108,696 |
| Server bytes                    | 69,685,670 | 19,189,625 |
| Local node_modules on disk      |    1.2 GiB |    1.5 GiB |

The Vercel server count includes the traced dependencies and maps in `__fallback.func`. The Worker count includes Wrangler's JavaScript and WASM output and excludes source maps. The new browser archive worker adds a lazy chunk. The two WOFF2 preloads total 54,240 bytes. The TTF inputs remain available for social images.

The tracked public directory changed from 36 files and 6,040,804 bytes to 39 files and 4,866,728 bytes. The generated file tree sprite is in use. The partner logo sources stay outside the static directory. Old moon, poster, and duplicate screenshot URLs redirect to the replacement files.

## Request samples

Each cell shows the first and second local GET in milliseconds, then the decoded body size in bytes. Vercel CPU is process CPU in milliseconds. Origin counts include external HTTP calls. The baseline used a fresh Node 26 process per pair with the generated handler and a static file server. It excludes Vercel ISR. Wrangler used one local process for all pairs, so later requests could reuse project metadata. The clients read each full response. A temporary wrapper counted outbound fetch calls. Missing wrapper headers confirmed that static hits skipped the Worker. The local CPU samples sum both workerd processes at 10 ms resolution. They include simulator overhead. A zero can mean less than one tick.

| Route                      |  Vercel ms | Node CPU ms | Origins |  Bytes |  Wrangler ms | Local CPU ms | Origins |  Bytes |
| -------------------------- | ---------: | ----------: | ------: | -----: | -----------: | -----------: | ------: | -----: |
| Home                       |  2.5 / 0.4 |   2.3 / 0.4 |   0 / 0 | 48,387 |   24.0 / 5.5 |       0 / 10 |   0 / 0 | 48,452 |
| Search                     |  2.6 / 0.6 |   2.5 / 0.6 |   0 / 0 | 37,412 |    4.4 / 3.9 |        0 / 0 |   0 / 0 | 36,958 |
| requests                   | 1297 / 911 |    869 / 69 |   2 / 1 | 81,739 |    5.8 / 5.2 |       10 / 0 |   0 / 0 | 82,851 |
| sampleproject              |  1168 / 88 |    799 / 27 |   2 / 1 | 83,963 |  526.7 / 9.1 |      270 / 0 |   2 / 0 | 85,665 |
| requests 2.32.5            |  1284 / 85 |    928 / 50 |   2 / 1 | 82,723 |  643.1 / 9.5 |      160 / 0 |   2 / 0 | 84,910 |
| requests README            | 1107 / 0.6 |   768 / 2.9 |   1 / 0 |  9,639 |    6.8 / 5.7 |       10 / 0 |   0 / 0 |  9,699 |
| 2.32.5 file tree           |  551 / 1.2 |   281 / 2.5 |   2 / 0 |  8,418 |  431.3 / 5.5 |      20 / 10 |   1 / 0 |  8,418 |
| 2.32.5 src/requests/api.py | 2079 / 1.4 |     490 / 7 |   2 / 0 | 32,472 |  174.9 / 5.2 |       20 / 0 |   1 / 0 | 32,472 |
| nuxt version badge         | 2495 / 1.2 |   442 / 6.8 |   1 / 0 |    556 | 1219.3 / 4.7 |      30 / 10 |   1 / 0 |    650 |
| requests social image      | 1188 / 8.9 |    308 / 22 |   3 / 0 |    306 |    3.2 / 3.1 |        0 / 0 |   0 / 0 | 38,939 |

The baseline social image returned 404 locally. The preview served a static PNG. Wrangler reported static hits on home, search, requests, and its image. The second anonymous sampleproject HTML and payload requests hit the Worker cache. Cookie and authorization requests bypassed it. The initial requests API response fell from 20,386 to 1,716 bytes. Full page HTML grew.

Chromium with an emulated iPhone 14 reported 841,166 and 388,354 transferred bytes on the first home visit. Local compression and script delivery differ. The baseline server could not reproduce Vercel Analytics. The preview made no Vercel requests.

A first search on the baseline reached 431.6 MiB of renderer RSS on macOS. The browser cached 13,892,303 bytes of names. An equivalent direct request to the PyPI simple index returned 10,545,641 gzip bytes. The search worker is unchanged. Physical mobile memory remains unmeasured.

## Deployment gate

Cold package renders consumed 160 and 270 ms of local process CPU. Billed CPU, peak isolate memory, and daily usage need a deployed preview. Local wall time cannot prove the 10 ms CPU limit. Cold SSR, archive decoding, and dynamic social images remain risks. Verify these routes under representative traffic and exercise OAuth with two accounts before moving DNS.
