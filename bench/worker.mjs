import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { globSync } from 'node:fs'
import { join } from 'node:path'
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare'
import { fixture } from './origins.mjs'

const output = process.argv[2]
const root = join(output, 'server')
const modules = ['index.mjs', ...globSync(['chunks/**/*.mjs', 'wasm/*.wasm'], { cwd: root })]
const origins = []
const mf = new Miniflare(
  convertV4MiniflareOptions({
    compatibilityDate: '2026-01-31',
    compatibilityFlags: ['nodejs_compat', 'fetch_redirect_error'],
    modulesRoot: root,
    modules: modules.map(path => ({
      type: path.endsWith('.wasm') ? 'CompiledWasm' : 'ESModule',
      path: join(root, path),
    })),
    assets: {
      directory: join(output, 'public'),
      binding: 'ASSETS',
      routerConfig: { has_user_worker: true },
    },
    cf: false,
    async outboundService(request) {
      const data = await fixture(request.url, origins)
      return new Response(data.body, { status: data.status, headers: data.headers })
    },
  }),
)

function sample() {
  const listing = execFileSync('ps', ['-axo', 'ppid=,pid=,time=,rss=,comm='], { encoding: 'utf8' })
  const processes = listing
    .trim()
    .split('\n')
    .map(line => line.trim().split(/\s+/))
  const workers = processes.filter(
    ([parent, , , , command]) => Number(parent) === process.pid && command?.endsWith('workerd'),
  )
  assert.equal(workers.length, 1, 'Expected a single workerd child')
  const [, pid, time, rss] = workers[0]
  const cpuMs = time.split(':').reduce((total, part) => total * 60 + Number(part), 0) * 1000
  assert(time.includes('.') && Number.isFinite(cpuMs), 'Expected subsecond ps CPU time (macOS)')
  return { pid, cpuMs, rssBytes: Number(rss) * 1024 }
}

let start
process.on('message', action => {
  const now = sample()
  if (action === 'start') {
    origins.length = 0
    start = now
    process.send('started')
  } else {
    assert.equal(now.pid, start.pid)
    process.send({ cpuMs: Math.round(now.cpuMs - start.cpuMs), rssBytes: now.rssBytes, origins })
  }
})
process.on('disconnect', () => mf.dispose())
process.stdout.write('Listening on ' + (await mf.ready).origin + '\n')
