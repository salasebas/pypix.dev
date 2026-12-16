export default defineEventHandler(async event => {
  const project = await fetchPypiProject(
    getRouterParam(event, 'name') ?? '',
    getRouterParam(event, 'version', { decode: true }),
  )
  return (project.urls ?? []).map(describeDistribution)
})
