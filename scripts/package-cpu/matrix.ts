import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { stringify } from 'devalue'
import { body } from './fixture.ts'

const root = new URL('../../', import.meta.url)
registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('#shared/') || id.startsWith('#server/'))
      return next(new URL(id.slice(1) + '.ts', root).href, context)
    if (id.startsWith('.') && context.parentURL?.endsWith('.ts') && !id.endsWith('.ts'))
      return next(id + '.ts', context)
    return next(id, context)
  },
})
const { renderReadmeHtml } = await import('../../server/utils/readme.ts')
async function prepare() {
  const { info } = JSON.parse(body)
  const readme = await renderReadmeHtml(info.description, info.name)
  return { html: readme.html, payload: stringify(readme) }
}
const page = await prepare()
assert.match(page.html, /shiki/)
assert.doesNotMatch(page.html, /<script/)
let calls = 0
let cached = true
let processing = 0
const upstream = createServer(async (_, res) => {
  calls++
  const start = process.cpuUsage()
  const data = cached ? page : await prepare()
  const cpu = process.cpuUsage(start)
  processing += (cpu.user + cpu.system) / 1000
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(data))
})
const host = '127.0.0.1'
async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, host)
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  return String(address.port)
}
const url = 'http://' + host + ':' + (await listen(upstream))
const engines = ['nuxt', 'astro', 'next', 'react', 'preact', 'svelte', 'svelte-vite']
const paired = process.argv.includes('--paired')
const rounds = Number(process.env.ROUNDS ?? (paired ? 4 : 5))
const count = Number(process.env.REQUESTS ?? 60)
assert(Number.isSafeInteger(rounds) && rounds > 0 && Number.isSafeInteger(count) && count > 0)
const metrics = new Map<string, number[]>()
function add(key: string, value: number) {
  const values = metrics.get(key) ?? []
  values.push(value)
  metrics.set(key, values)
}

function groupCpu(group: number) {
  const stats = execFileSync('ps', ['-axo', 'pgid=,time='], { encoding: 'utf8' })
  let total = 0
  for (const line of stats.trim().split('\n')) {
    const [id, time] = line.trim().split(/\s+/)
    if (Number(id) === group && time)
      total += time.split(':').reduce((sum, n) => sum * 60 + Number(n), 0) * 1000
  }
  return total
}

function command(engine: string, mode: string, fast: boolean, port: string) {
  const bind = ['--host', host, '--port', port]
  const dev = mode === 'dev'
  const build = mode === 'build'
  const vite = 'node_modules/vite/bin/vite.js'
  switch (engine) {
    case 'nuxt':
      return mode === 'start'
        ? ['.output/server/index.mjs']
        : ['../../../node_modules/nuxt/bin/nuxt.mjs', mode, ...(dev ? bind : [])]
    case 'astro':
      return mode === 'start'
        ? ['dist/server/entry.mjs']
        : ['node_modules/astro/bin/astro.mjs', mode, ...(dev ? [...bind, '--ignore-lock'] : [])]
    case 'next':
      return ['node_modules/next/dist/bin/next', mode, ...(build ? [] : ['-H', host])]
    case 'svelte':
      return mode === 'start'
        ? ['build/index.js']
        : [vite, mode, ...(fast ? ['--mode', 'fast'] : [])]
    default:
      if (build)
        return [
          vite,
          'build',
          '--ssr',
          engine === 'svelte-vite' ? 'entry.ts' : 'entry.tsx',
          ...(fast ? ['--mode', 'fast', '--minify', 'oxc', '--outDir', 'dist-fast'] : []),
        ]
      return ['server.ts', ...(dev ? [] : ['--production']), ...(fast ? ['--fast'] : [])]
  }
}

async function sample(engine: string, mode: string, fast: boolean) {
  const key = [fast ? 'fast' : 'default', engine, mode].join(',')
  const probe = createServer()
  const port = await listen(probe)
  probe.close()
  const start = performance.now()
  const app = spawn(process.execPath, command(engine, mode, fast, port), {
    cwd: new URL('./' + engine + '/', import.meta.url),
    detached: true,
    env: {
      ...process.env,
      HOST: host,
      PORT: port,
      README_URL: url,
      BENCH_MATRIX: '1',
      BENCH_FAST: fast ? '1' : '0',
      NEXT_FAST: fast ? '1' : '0',
      NUXT_TELEMETRY_DISABLED: '1',
      NEXT_TELEMETRY_DISABLED: '1',
      ASTRO_TELEMETRY_DISABLED: '1',
    },
  })
  assert(app.pid)
  const group = app.pid
  let logs = ''
  for (const stream of [app.stdout, app.stderr])
    stream.on('data', chunk => {
      logs = (logs + chunk).slice(-3000)
    })
  const exited = once(app, 'exit')
  async function get() {
    const before = calls
    const t = performance.now()
    const response = await fetch('http://' + host + ':' + port, {
      signal: AbortSignal.timeout(30000),
    })
    const html = await response.text()
    const elapsed = performance.now() - t
    if (response.status === 503 && calls === before) return false
    assert(
      response.ok && html.includes(page.html) && html.includes(page.payload),
      html.slice(0, 400),
    )
    assert.equal(calls - before, 1)
    return elapsed
  }
  try {
    if (mode === 'build') {
      const [status] = await exited
      assert.equal(status, 0)
      add(key + ',wall', performance.now() - start)
      return
    }
    cached = true
    while (true) {
      assert(app.exitCode === null && performance.now() - start < 60000, 'Startup failed')
      try {
        if (await get()) break
      } catch (error) {
        if (!(
          error instanceof TypeError &&
          error.cause instanceof Error &&
          'code' in error.cause &&
          (error.cause.code === 'ECONNREFUSED' || error.cause.code === 'ECONNRESET')
        ))
          throw error
      }
      await delay(10)
    }
    add(key + ',first', performance.now() - start)
    for (const state of ['warm', 'miss']) {
      cached = state === 'warm'
      for (let i = 0; i < 6; i++) assert(await get())
      const baseline = groupCpu(group)
      processing = 0
      for (let i = 0; i < count; i++) {
        const elapsed = await get()
        assert(elapsed)
        add(key + ',' + state, elapsed)
      }
      const delta = groupCpu(group) - baseline
      assert(delta >= 0)
      add(key + ',' + state + '-cpu', delta / count)
      if (!cached) add(key + ',readme-cpu', processing / count)
    }
  } catch (error) {
    console.error(key, logs)
    throw error
  } finally {
    if (app.exitCode === null && app.signalCode === null) {
      process.kill(-group, 'SIGTERM')
      await exited
    }
  }
}

function report() {
  for (const [key, values] of metrics) {
    values.sort((a, b) => a - b)
    const quantiles = [0.5, 0.95].map(p => values[Math.ceil(values.length * p) - 1]!.toFixed(3))
    console.log([key, values.length, ...quantiles].join(','))
  }
  metrics.clear()
}

console.log('config,engine,mode,metric,n,p50_ms,p95_ms')
try {
  const selection = process.argv.slice(2).filter(name => name !== '--paired')
  const projects = engines.filter(engine => !selection.length || selection.includes(engine))
  assert(projects.length)
  if (paired) {
    for (const engine of projects) {
      console.error('paired', engine)
      for (let i = 0; i < rounds; i++) {
        for (const fast of i % 2 ? [true, false] : [false, true]) {
          await sample(engine, 'dev', fast)
          await sample(engine, 'build', fast)
          await sample(engine, 'start', fast)
        }
      }
      report()
    }
  } else {
    for (const fast of [false, true]) {
      for (const engine of projects) {
        console.error(fast ? 'fast' : 'default', engine)
        for (let i = 0; i < rounds; i++) {
          await sample(engine, 'dev', fast)
          if (i < 3) await sample(engine, 'build', fast)
          await sample(engine, 'start', fast)
        }
        report()
      }
    }
  }
} finally {
  upstream.close()
}
