export function normalizePypiName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[-_.]+/g, '-')
}

export const RECENT_VERSIONS_COUNT = 5

export function isPypiPrerelease(version: string): boolean {
  const [release = ''] = version.split('+')
  return /\d[-_.]?(?:a(?:lpha)?|b(?:eta)?|c|rc|pre(?:view)?|dev)(?![a-z])/i.test(release)
}
