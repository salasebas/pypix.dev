export function parseWheelTags(filename = '') {
  const tags = filename.match(/-([\w.]+)-([\w.]+)-([\w.]+)\.whl$/i)
  if (!tags) return null
  return { python: tags[1]!, abi: tags[2]!, platform: tags[3]! }
}
