import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const mib = 1024 * 1024

function inventory(directory: string) {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile())
    .map(file => {
      const path = join(file.parentPath, file.name)
      return { path, size: statSync(path).size }
    })
}

const assets = inventory('.output/public')
assert(assets.length <= 20_000, 'Too many static assets')
for (const asset of assets) assert(asset.size <= 25 * mib, asset.path)

const modules = inventory('.output/upload').filter(file => !file.path.endsWith('.map'))
const bytes = modules.reduce((total, file) => total + file.size, 0)
assert(bytes <= 64 * mib, 'Worker exceeds 64 MiB')
console.log(`${assets.length} assets, ${bytes} bytes in the uncompressed Worker upload`)

for (const route of ['', 'search', 'blog', 'package/requests', 'package/flask', 'package/pip']) {
  const dir = join('.output/public', route)
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  assert(!html.includes('/_vercel/'), route)
  assert(statSync(join(dir, '_payload.json')).size > 0, route)
  if (route.startsWith('package/')) {
    assert(html.includes(`rel="canonical" href="https://pypix.dev/${route}"`), route)
    const images = [...html.matchAll(/property="og:image" content="([^"]+)"/g)]
    assert(images.length, route)
    for (const [, image] of images) {
      assert(image, route)
      const url = new URL(image)
      assert.equal(url.origin, new URL(process.env.URL || 'https://pypix.dev').origin, route)
      assert(url.pathname.startsWith('/_og/s/'), image)
      assert(statSync(join('.output/public', url.pathname)).size > 0, image)
    }
    assert(html.toLowerCase().includes(`<title>${route.slice(8)} - pypix</title>`), route)
  }
}
