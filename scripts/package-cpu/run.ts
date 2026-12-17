import { mkdirSync, writeFileSync } from 'node:fs'
import { execFile, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { text, body } from './fixture.ts'

mkdirSync('.cache', { recursive: true })
writeFileSync(
  '.cache/original-shiki.ts',
  execFileSync('git', ['show', '9d1a7a90:server/utils/shiki.ts']),
)
const server = createServer((_, response) => {
  setTimeout(() => response.end(_.url === '/python' ? body : text), 20)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
assert(address && typeof address !== 'string')
const variants = ['python', 'text'].flatMap(kind =>
  ['astro-original', 'nuxt-original', 'nuxt-lazy', 'astro-lazy'].map(v => v + '-' + kind),
)
const samples = new Map<string, number[][]>()
const digests = new Map<string, string>()
const profile = process.argv.includes('--profile')
try {
  for (let run = 0; run < (profile ? 1 : 24); run++) {
    for (const variant of variants) {
      const flags = profile
        ? [
            '--cpu-prof',
            '--cpu-prof-interval=100',
            '--cpu-prof-dir=.cache',
            '--cpu-prof-name=' + variant + '.cpuprofile',
          ]
        : []
      const { stdout } = await promisify(execFile)(process.execPath, [
        ...flags,
        fileURLToPath(new URL('./sample.ts', import.meta.url)),
        ...variant.split('-'),
        'http://127.0.0.1:' + address.port,
      ])
      const result: { digest: string; rows: Record<string, number[]> } = JSON.parse(stdout)
      const kind = variant.split('-')[2]!
      if (!digests.has(kind)) digests.set(kind, result.digest)
      assert.equal(result.digest, digests.get(kind), variant)
      for (const [stage, values] of Object.entries(result.rows)) {
        const key = variant + ',' + stage
        const group = samples.get(key) ?? []
        group.push(values)
        samples.set(key, group)
      }
    }
    variants.push(variants.shift()!)
  }
} finally {
  server.close()
}
console.log('variant,stage,n,cpu_p50_ms,cpu_p95_ms,wall_p50_ms,wall_p95_ms')
for (const [key, group] of samples) {
  const summary = [0, 1].flatMap(i => {
    const sorted = group.map(row => row[i]!).sort((a, b) => a - b)
    return [0.5, 0.95].map(q => sorted[Math.ceil(q * sorted.length) - 1]!.toFixed(4))
  })
  console.log([key, group.length, ...summary].join(','))
}
