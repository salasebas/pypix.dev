import { matchRoute, readFixture } from '../test/fixtures/mock-routes.cjs'

function responseFor(url) {
  const index = url.match(/^https:\/\/pypi\.org\/simple\/([\w.-]+)\/$/)
  if (index) {
    const data = readFixture(`pypi/index/${index[1]}.json`)
    if (data) return Response.json(data)
  }
  const match = matchRoute(url)
  if (!match) throw new Error(`Missing origin fixture for ${url}`)
  const { body, contentType, status } = match.response
  return new Response(body, { status, headers: { 'content-type': contentType } })
}

export async function fixture(url, origins) {
  const entry = { url }
  origins.push(entry)
  const response = responseFor(url)
  entry.status = response.status
  entry.bytes = (await response.clone().arrayBuffer()).byteLength
  return response
}
