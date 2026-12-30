import { table } from 'node:console'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const samples = readFileSync(0, 'utf8')
  .trim()
  .split('\n')
  .map(line => JSON.parse(line))
for (const sample of samples) {
  assert.equal(sample.errors.length, 0, 'Discard runs with errors')
  for (const entry of [...sample.requests, ...sample.origins]) {
    assert(entry.status >= 200 && entry.status < 400, JSON.stringify(entry))
  }
}

function summarize(rows, field) {
  const values = rows.map(field).sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
  const [low, center, high] = [values[0], median, values.at(-1)].map(n => Number(n.toFixed(2)))
  return low === high ? center : `${center} [${low}, ${high}]`
}

const groups = Object.groupBy(samples, row =>
  JSON.stringify([row.build, row.builtAt, row.project, row.phase]),
)
const report = Object.values(groups).map(rows => {
  const { build, project, phase } = rows[0]
  return {
    build,
    project,
    phase,
    runs: rows.length,
    requests: summarize(rows, r => r.requests.length),
    origins: summarize(rows, r => r.origins.length),
    originBytes: summarize(rows, r => r.origins.reduce((sum, origin) => sum + origin.bytes, 0)),
    bytes: summarize(rows, r => r.bytes),
    readyMs: summarize(rows, r => r.readyMs),
    cpuMs: summarize(rows, r => r.cpuMs),
    rssMiB: summarize(rows, r => r.rssBytes / 1024 ** 2),
  }
})
table(report)
