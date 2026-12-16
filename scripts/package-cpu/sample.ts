import type fixture from '../../test/fixtures/pypi/projects/requests.json'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [engine, revision, kind, fixtureUrl] = process.argv.slice(2)
if (!fixtureUrl) throw Error('Missing fixture URL')
const rows: Record<string, number[]> = {}
function start() {
  const wall = performance.now()
  const cpu = process.cpuUsage()
  return (stage: string, count = 1) => {
    const { user, system } = process.cpuUsage(cpu)
    rows[stage] = [(user + system) / 1000 / count, (performance.now() - wall) / count]
  }
}

const boot = start()
const root = new URL('../../', import.meta.url)
Object.assign(globalThis, { start })
registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('#shared/') || id.startsWith('#server/'))
      return next(new URL(id.slice(1) + '.ts', root).href, context)
    if (id.startsWith('.') && context.parentURL?.endsWith('.ts') && !id.endsWith('.ts'))
      return next(id + '.ts', context)
    return next(id, context)
  },
  load(url, context, next) {
    if (revision === 'original' && url.endsWith('/server/utils/shiki.ts'))
      return {
        format: 'module-typescript',
        source: readFileSync('.cache/original-shiki.ts', 'utf8'),
        shortCircuit: true,
      }
    if (!url.endsWith('/server/utils/readme.ts')) return next(url, context)
    const source = readFileSync(new URL(url), 'utf8')
      .replace('const shiki = await', 'const setup = globalThis.start(); const shiki = await')
      .replace(
        'const rawHtml = frontmatterHtml',
        'setup("grammar"); const rawHtml = frontmatterHtml',
      )
      .replace(
        'const html = highlightCodeSync',
        'const code = globalThis.start(); const html = highlightCodeSync',
      )
      .replace('// Add copy button', 'code("highlight")')
      .replace(
        'const sanitized = sanitizeHtml',
        'const clean = globalThis.start(); const sanitized = sanitizeHtml',
      )
      .replace(
        'const validHtml = removeNestedAnchors',
        'clean("sanitize"); const validHtml = removeNestedAnchors',
      )
    return { format: 'module-typescript', source, shortCircuit: true }
  },
})
const { renderReadmeHtml } = await import('../../server/utils/readme.ts')
const { stringify } = await import('devalue')
const { createServer } = await import('node:http')
const { once } = (await import('node:events')).default
const nuxt = engine === 'nuxt'
const entry = nuxt ? './nuxt/.output/server/index.mjs' : './astro/dist/server/entry.mjs'
const { listener, handler } = await import(new URL(entry, import.meta.url).href)
let page: { html: string; payload: string }
const server = createServer((req, res) => {
  if (req.url === '/control') return res.end(control)
  if (nuxt) listener(Object.assign(req, { page }), res)
  else handler(req, res, undefined, page)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
assert(address && typeof address !== 'string')
const origin = 'http://127.0.0.1:' + address.port
boot('imports')
const cold = start()
const network = start()
const body = await (await fetch(fixtureUrl + '/' + kind)).text()
network('http')
const parse = start()
const { info }: typeof fixture = JSON.parse(body)
parse('json')
const markdown = start()
const readme = await renderReadmeHtml(info.description, info.name)
markdown('readme')
async function request(state: string) {
  const total = start()
  const serialize = start()
  page = { html: readme.html, payload: stringify(readme) }
  serialize(state + '.serialize')
  const ssr = start()
  const response = await fetch(origin)
  const bytes = Buffer.from(await response.arrayBuffer())
  ssr(state + '.ssr')
  total(state + '.render')
  assert.equal(response.status, 200)
  return bytes
}
const bytes = await request('cold')
cold('cold')
boot('startup+first')
const control = bytes
const fragment = bytes.toString().match(/<section id="readme">.*?<\/section>/s)?.[0]
assert(
  fragment && fragment.includes(readme.html) && fragment.includes(stringify(readme)),
  bytes.toString(),
)
if (kind === 'python') assert.match(readme.html, /shiki/)
assert.doesNotMatch(readme.html, /<script/)
for (const i of [0, 1]) {
  rows.markdown ??= []
  rows.markdown[i] =
    rows.readme![i]! - rows.grammar![i]! - (rows.highlight?.[i] ?? 0) - rows.sanitize![i]!
}
for (let i = 0; i < 5; i++) await request('warm')
await request('warm')
const transport = start()
const echo = await fetch(origin + '/control')
await echo.arrayBuffer()
transport('loopback')
server.close()
const cache = new Map([['requests', bytes]])
const hit = start()
let size = 0
for (let i = 0; i < 1000; i++) size += Buffer.from(cache.get('requests')!).length
hit('html', 1000)
assert.equal(size, bytes.length * 1000)
process.stdout.write(
  JSON.stringify({ rows, digest: createHash('sha256').update(fragment).digest('hex') }),
)
