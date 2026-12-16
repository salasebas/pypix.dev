export default defineEventHandler(async event => {
  const name = getRouterParam(event, 'name') ?? ''
  const project = await fetchPypiProject(name, getRouterParam(event, 'version', { decode: true }))
  const filename = getQuery(event).filename
  const file = project.urls?.find(item => item.filename === filename)
  if (!file?.filename || !file.digests?.sha256) throw createError({ statusCode: 404 })
  const index = await fetchPypiIndex(name)
  const entry = index.files.find(
    item => item.filename === filename && item.hashes.sha256 === file.digests?.sha256,
  )
  if (!entry) throw createError({ statusCode: 404 })
  return inspectDistribution(file, entry)
})
