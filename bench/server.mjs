import { fixture } from './origins.mjs'

const origins = []
globalThis.fetch = input => fixture(input instanceof Request ? input.url : String(input), origins)

let cpu
process.on('message', action => {
  if (action === 'start') {
    origins.length = 0
    cpu = process.cpuUsage()
    process.send('started')
  } else {
    const { user, system } = process.cpuUsage(cpu)
    process.send({ cpuMs: (user + system) / 1000, rssBytes: process.memoryUsage.rss(), origins })
  }
})
