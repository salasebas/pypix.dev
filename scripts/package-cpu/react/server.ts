import { createServer } from 'node:http'

const production = process.argv.includes('--production')
const fast = process.argv.includes('--fast')
process.env.NODE_ENV = production ? 'production' : 'development'
const url = process.env.README_URL
if (!url) throw new Error('Missing README_URL')

const vite = production
  ? undefined
  : await (await import('vite')).createServer({
      appType: 'custom',
      mode: fast ? 'fast' : 'development',
      server: {
        host: '127.0.0.1',
        middlewareMode: true,
        warmup: fast ? { ssrFiles: ['./entry.tsx'] } : undefined,
      },
    })
const bundle = fast ? './dist-fast/entry.js' : './dist/entry.js'
const entry = production ? await import(bundle) : undefined

createServer(async (request, response) => {
  if (request.url !== '/' || request.method !== 'GET') {
    response.writeHead(404).end()
    return
  }
  try {
    const source = await fetch(url)
    if (!source.ok) throw new Error(`README returned ${source.status}`)
    const { html, payload } = await source.json()
    if (typeof html !== 'string' || typeof payload !== 'string') throw new Error('Invalid README')
    const { renderPage }: typeof import('./entry.js') = vite
      ? await vite.ssrLoadModule('/entry.tsx')
      : entry
    const section = renderPage(html, payload)
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(section)
  } catch (error) {
    console.error(error)
    response.writeHead(500).end()
  }
}).listen(Number(process.env.PORT), '127.0.0.1')
