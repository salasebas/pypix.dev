/* eslint-disable no-console */
/**
 * Records uv resolutions and the PyPI responses needed to replay them in
 * test/unit/shared/pypi/resolver.spec.ts. Requires uv. Wheels come from uv's answer, so the
 * fixture stays independent of the resolver under test.
 */
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const DATE = '2026-06-30'
const INDEX_START = '2026-05-01'
const OUTPUT = new URL('../test/fixtures/pypi/uv-resolutions.json', import.meta.url)

const CASES = [
  { requirement: 'six==1.17.0', python: '3.13', platform: 'linux' },
  { requirement: 'httpx==0.28.1', python: '3.13', platform: 'linux' },
  { requirement: 'requests==2.32.5', python: '3.13', platform: 'linux' },
  { requirement: 'requests[socks]==2.32.5', python: '3.13', platform: 'linux' },
  { requirement: 'click==8.1.8', python: '3.13', platform: 'linux' },
  { requirement: 'click==8.1.8', python: '3.13', platform: 'windows' },
  { requirement: 'redis==5.0.1', python: '3.11', platform: 'macos' },
  { requirement: 'redis==5.0.1', python: '3.13', platform: 'macos' },
  { requirement: 'dataclasses==0.8', python: '3.13', platform: 'linux' },
  { requirement: 'pyspark==3.5.0', python: '3.13', platform: 'linux' },
]
const TARGET_WHEELS = /-(?:py2\.py3|py3|cp311|cp313)-[^-]+-[^-]+\.whl$/
const UV_PLATFORMS: Record<string, string> = {
  linux: 'x86_64-manylinux_2_28',
  macos: 'aarch64-apple-darwin',
  windows: 'x86_64-pc-windows-msvc',
}

interface IndexFile {
  'filename': string
  'url': string
  'requires-python'?: string | null
  'core-metadata'?: unknown
  'upload-time': string
  'yanked'?: boolean | string
}

function resolveWithUv({ requirement, python, platform }: (typeof CASES)[number]) {
  const cutoff = new Date(Date.parse(DATE) + 86_400_000).toISOString()
  const args = ['pip', 'compile', '-', '--quiet', '--no-config', '--no-header', '--no-annotate']
  args.push('--only-binary', ':all:', '--exclude-newer', cutoff)
  args.push('--python-version', python, '--python-platform', UV_PLATFORMS[platform]!)
  try {
    const output = execFileSync('uv', args, { input: requirement, encoding: 'utf8', stdio: 'pipe' })
    return output.trim().split('\n')
  } catch (error) {
    if (String(error).includes('No solution found')) return null
    throw error
  }
}

const responses: Record<string, unknown> = {}

async function recordPackage(pin: string) {
  const [name = '', version = ''] = pin.replace(/\[.*\]/, '').split('==')
  const indexUrl = `https://pypi.org/simple/${name}/`
  const response = await fetch(indexUrl, {
    headers: { Accept: 'application/vnd.pypi.simple.v1+json' },
  })
  const { files }: { files: IndexFile[] } = await response.json()
  const wheels = files.filter(file => TARGET_WHEELS.test(file.filename))
  const selected = wheels.filter(file => file.filename.split('-')[1] === version)
  responses[indexUrl] = {
    files: wheels
      .filter(file => selected.includes(file) || file['upload-time'] >= INDEX_START)
      .map(file => ({
        'filename': file.filename,
        'url': file.url,
        'requires-python': file['requires-python'],
        'core-metadata': Boolean(file['core-metadata']),
        'upload-time': file['upload-time'],
        'yanked': file.yanked,
      })),
  }
  for (const { url } of selected) {
    const metadata = await fetch(`${url}.metadata`)
    responses[`${url}.metadata`] = (await metadata.text()).split(/\r?\n\r?\n/, 1)[0]!
  }
}

const cases = CASES.map(item => Object.assign(item, { uv: resolveWithUv(item) }))
const pins = new Set(cases.flatMap(item => [item.requirement, ...(item.uv ?? [])]))
await Promise.all(Array.from(pins, recordPackage))

const uv = execFileSync('uv', ['--version'], { encoding: 'utf8' }).trim()
writeFileSync(OUTPUT, `${JSON.stringify({ uv, date: DATE, cases, responses })}\n`)
console.log(`Recorded ${cases.length} resolutions with ${uv}`)
