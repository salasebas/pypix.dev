import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'

const { values, positionals } = parseArgs({
  options: { runs: { type: 'string', default: '1' }, check: { type: 'boolean' } },
  allowPositionals: true,
})
const runs = Number(values.runs)
assert(Number.isSafeInteger(runs) && runs > 0, 'Expected --runs to be a positive integer')
const builds = positionals.length ? positionals : ['.output']
const projects = [
  { name: 'requests', version: '2.32.4', summary: 'Python HTTP for Humans.', warm: true },
  { name: 'django', version: '5.2.8', summary: 'A high-level Python web framework.', warm: false },
]

async function visit(browser, build, project, run) {
  const output = resolve(build)
  const meta = JSON.parse(await readFile(join(output, 'nitro.json'), 'utf8'))
  const worker = meta.preset === 'cloudflare-module'
  assert(worker || meta.preset === 'node-server', 'Expected a Node or Worker build')
  const page = await browser.newPage({ serviceWorkers: 'block', locale: 'en-US' })
  page.setDefaultTimeout(10000)
  const cwd = await mkdtemp(join(tmpdir(), 'pypix-bench-'))
  const server = fork(
    worker ? new URL('./worker.mjs', import.meta.url) : join(output, 'server/index.mjs'),
    worker ? [output] : [],
    {
      cwd,
      execArgv: worker ? [] : ['--import', new URL('./server.mjs', import.meta.url).href],
      env: {
        PATH: process.env.PATH,
        NITRO_HOST: '127.0.0.1',
        NITRO_PORT: '0',
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
    },
  )
  try {
    const lines = createInterface({ input: server.stdout })
    let base
    for await (const line of lines) {
      base = line.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
      if (base) break
    }
    assert(base, 'Server did not start')
    const url = base + '/package/' + project.name
    const release = url + '/v/' + project.version
    const link = page.locator(`#versions a[href="/package/${project.name}/v/${project.version}"]`)
    if (project.warm) {
      const prime = await fetch(url)
      assert.equal(prime.status, 200)
      await prime.text()
    }

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    const requests = []
    const cached = new Set()
    cdp.on('Network.requestServedFromCache', ({ requestId }) => cached.add(requestId))
    cdp.on('Network.responseReceived', ({ requestId, response }) => {
      if (cached.has(requestId) || response.fromDiskCache || !response.url.startsWith(base + '/'))
        return
      requests.push({ path: response.url.slice(base.length), status: response.status })
    })
    let bytes = 0
    cdp.on('Network.loadingFinished', event => {
      bytes += event.encodedDataLength
    })
    const errors = []
    const pending = new Set()
    page.on('request', request => pending.add(request))
    page.on('requestfinished', request => pending.delete(request))
    page.on('pageerror', error => errors.push(error.message))
    page.on('requestfailed', request => errors.push([request.url(), request.failure()]))
    page.on('response', response => {
      if (response.status() >= 400) errors.push([response.url(), response.status()])
    })

    async function phase(name, action) {
      requests.length = 0
      bytes = 0
      server.send('start')
      await once(server, 'message', { signal: AbortSignal.timeout(10000) })
      const start = performance.now()
      await action()
      const readyMs = performance.now() - start
      await delay(350)
      const wallMs = performance.now() - start
      server.send('end')
      const [metrics] = await once(server, 'message', { signal: AbortSignal.timeout(10000) })
      const { origins } = metrics
      for (const request of pending) errors.push(['unfinished', request.url()])
      const record = {
        build,
        runtime: meta.preset,
        requests,
        builtAt: meta.date,
        run,
        project: project.name,
        warm: project.warm,
        phase: name,
        readyMs,
        wallMs,
        bytes,
        ...metrics,
        errors,
      }
      process.stdout.write(JSON.stringify(record) + '\n')
      assert.deepEqual(errors, [])
      for (const entry of [...requests, ...origins]) {
        assert(entry.status >= 200 && entry.status < 400, JSON.stringify(entry))
      }
      if (values.check) {
        const payloads = requests.filter(request => request.path.includes('/_payload.json'))
        assert.equal(payloads.length, name === 'interaction' ? 1 : 0, name)
        if (name === 'idle') assert.equal(requests.length, 0)
      }
    }

    async function direct() {
      const response = await page.goto(url)
      assert.equal(response.status(), 200)
      const html = await response.text()
      assert(html.includes('id="package-article"') && html.includes(project.summary))
      await link.waitFor()
      await page.getByRole('button', { name: 'Copy README' }).waitFor()
    }
    await phase('direct', direct)
    await phase('idle', async () => {
      await link.scrollIntoViewIfNeeded()
      await delay(1000)
    })
    await phase('interaction', () => link.hover())
    await phase('navigation', async () => {
      await link.click()
      await page.waitForURL(release)
      await page
        .getByRole('button', { name: new RegExp('^' + RegExp.escape(project.version)) })
        .first()
        .waitFor()
      assert.equal(
        await page.evaluate(() => performance.getEntriesByType('navigation')[0].name),
        url,
      )
    })
    await phase('repeat', direct)
  } finally {
    await page.close()
    if (worker && server.connected) server.disconnect()
    else server.kill()
    if (server.exitCode === null && !server.signalCode) await once(server, 'exit')
    await rm(cwd, { recursive: true, force: true })
  }
}

const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})
try {
  for (let run = 1; run <= runs; run++) {
    for (const build of builds) {
      for (const project of projects) await visit(browser, build, project, run)
    }
  }
} finally {
  await browser.close()
}
