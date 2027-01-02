import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

const origin = process.argv[2]
assert(origin, 'Pass the preview URL from the deployment output')

async function get(path: string, status = 200) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  })
  assert.equal(response.status, status, path)
  for (const cookie of response.headers.getSetCookie()) {
    assert.doesNotMatch(cookie, /^(?:h3|atproto_oauth_req[^=]*)=/i, path)
  }
  return response
}

const translations = await (await get('/lunaria/status.json')).json()
assert.equal(translations.sourceLocale.lang, 'en')
assert(translations.sourceLocale.totalKeys > 0)
const english = translations.locales.find((locale: { lang: string }) => locale.lang === 'en-US')
assert.equal(english.percentComplete, 100)
assert.deepEqual(english.missingKeys, [])

const home = await (await get('/')).text()
const styles = [...home.matchAll(/href="(\/_nuxt\/[^"]+\.css)"/g)]
assert(styles.length > 0, 'Missing homepage CSS')
for (const [, href] of styles) {
  assert(href)
  const css = await get(href)
  assert.match(css.headers.get('content-type') ?? '', /^text\/css\b/)
  assert((await css.text()).includes('{'), href)
}
for (const logo of ['/extra/npmx-cute.svg', '/extra/npmx-dark-press.png']) {
  const image = await get(logo)
  assert.match(image.headers.get('content-type') ?? '', /^image\//)
  assert((await image.arrayBuffer()).byteLength > 0, logo)
}

const path = '/package/requests'
const page = await get(path)
const html = await page.text()
assert.match(html, /<h1[^>]+title="requests"/)
assert.match(html, /Installing Requests and Supported Versions/i)
assert.match(page.headers.get('cache-control') ?? '', /s-maxage=86400\b/)
assert(html.includes('rel="canonical" href="' + new URL(path, origin).href + '"'))
for (const extension of ['js', 'css']) {
  const asset = html.match(new RegExp('/_nuxt/[^" ]+?\\.' + extension + '(?=")'))?.[0]
  assert(asset, extension)
  const response = await get(asset)
  assert((await response.arrayBuffer()).byteLength > 0)
}

const readme = await (await get('/api/pypi/readme/requests')).json()
assert.match(readme.html, /Installing Requests and Supported Versions/i)
for (const version of ['2.32.5', '2.32.3']) {
  const metadata = await (await get('/api/pypi/package/requests?version=' + version)).json()
  assert.equal(metadata.requestedVersion.version, version)
  const release = await (await get('/api/pypi/version/requests?version=' + version)).json()
  assert.equal(release.version, version)
}

const search = await get('/api/pypi/names?q=requests&size=5')
assert.match(search.headers.get('cache-control') ?? '', /s-maxage=3600\b/)
assert.equal((await search.json()).names[0], 'requests')

const recent = await (await get('/api/pypi/package/requests')).json()
const full = await (await get('/api/pypi/package/requests?history=all')).json()
assert(Object.keys(full.versions).length > Object.keys(recent.versions).length)

const timeline = '/api/pypi/timeline/requests?offset='
const firstTwo = await (await get(timeline + '0&limit=2')).json()
assert.equal(firstTwo.versions.length, 2)
for (const offset of [0, 1]) {
  const single = await (await get(timeline + offset + '&limit=1')).json()
  assert.deepEqual(single.versions, [firstTwo.versions[offset]])
}

for (const preference of ['sdist', 'wheels']) {
  const query = '?filePreference=' + preference
  const files = await (await get('/api/pypi/files/requests/v/2.32.5' + query)).json()
  const source = preference === 'sdist'
  assert.equal(
    files.tree.some((entry: { name: string }) => entry.name === 'HISTORY.md'),
    source,
  )
  await get('/api/pypi/file/requests/v/2.32.5/HISTORY.md' + query, source ? 200 : 404)
}

const versionPage = await (await get(path + '/v/2.32.5')).text()
assert.match(versionPage, /version-selector-button"><span[^>]*>2\.32\.5</)
await get(path + '/v/99999.0.0', 404)
for (const route of [
  '/search?q=requests',
  '/compare?packages=requests,django',
  '/package-code/requests/v/2.32.5',
]) {
  const body = await (await get(route)).text()
  assert.doesNotMatch(body, /\/api\/auth\/|auth-modal/)
}

for (let attempt = 0; attempt < 4; attempt++) {
  const cached = await get(path)
  await cached.text()
  if (cached.headers.get('x-amplify-cache') === 'Hit') break
  assert(attempt < 3, 'Amplify did not serve a cached response')
  await wait(1000)
}
