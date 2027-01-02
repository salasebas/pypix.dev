import type { PypiRequirement } from '../types/pypi-release'
import { normalizePypiName } from '../utils/pypi'

const MARKER_TOKENS = /"[^"]*"|'[^']*'|not\s+in|\w+|[!<>=~]+|[()]/g

function matchesWithoutExtra(left: string, operator: string, right: string): boolean {
  if (left !== 'extra' && right !== 'extra') return true
  const value = left === 'extra' ? right : left
  if (!value.startsWith('"') && !value.startsWith("'")) return true
  const literal = value.slice(1, -1)
  if (operator === '==') return literal === ''
  if (operator === '!=') return literal !== ''
  if (operator === 'in') return left === 'extra' || literal === ''
  if (operator.startsWith('not')) return left !== 'extra' && literal !== ''
  return true
}

function requiresExtra(raw: string): boolean {
  const specifier = raw.replace(/@\s*\S+/, '')
  const separator = specifier.indexOf(';')
  if (separator < 0) return false
  const marker = specifier.slice(separator + 1)
  const tokens = marker.match(MARKER_TOKENS) ?? []
  const parents: { alternative: boolean; conjunction: boolean }[] = []
  let alternative = false
  let conjunction = true
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '(') {
      parents.push({ alternative, conjunction })
      alternative = false
      conjunction = true
    } else if (token === ')') {
      const parent = parents.pop()
      if (!parent) return false
      conjunction = parent.conjunction && (alternative || conjunction)
      alternative = parent.alternative
    } else if (token === 'or') {
      alternative ||= conjunction
      conjunction = true
    } else if (token !== 'and') {
      const operator = tokens[++i]
      const right = tokens[++i]
      if (!token || !operator || !right) return false
      conjunction &&= matchesWithoutExtra(token, operator, right)
    }
  }
  return !parents.length && !alternative && !conjunction
}

export function getPypiRequirements(
  requiresDist: string[] | null | undefined,
): PypiRequirement[] | null {
  return (
    requiresDist?.map(raw => {
      const name = raw.trimStart().match(/^[a-z0-9](?:[\w.-]*[a-z0-9])?/i)?.[0] ?? null
      return { name, raw, optional: requiresExtra(raw) }
    }) ?? null
  )
}

/** Reads the dependency fields of a core metadata file. */
export function parseCoreMetadata(metadata: string) {
  const headers = metadata.split(/\r?\n\r?\n/, 1)[0]!.replace(/\r?\n[ \t]+/g, ' ')
  return {
    name: headers.match(/^Name:(.+)$/im)?.[1]?.trim(),
    version: headers.match(/^Version:(.+)$/im)?.[1]?.trim(),
    requirements: Array.from(headers.matchAll(/^Requires-Dist:(.+)$/gim), match =>
      match[1]!.trim(),
    ),
    python: headers.match(/^Requires-Python:(.+)$/im)?.[1]?.trim(),
  }
}

/** Writes equal constraints the same way, whatever tool generated the metadata. */
export function normalizePypiConstraint({ name, raw }: PypiRequirement): string {
  const text = raw
    .trim()
    .slice(name?.length ?? 0)
    .trim()
  if (/^(?:\[[^\]]*\]\s*)?@/.test(text)) return text

  const separator = `${text};`.indexOf(';')
  const requirement = text.slice(0, separator)
  const marker = text.slice(separator + 1)
  const [, extras = '', versions = ''] =
    requirement.replace(/\s/g, '').match(/^(?:\[([^\]]*)\])?\(?([^)]*)\)?$/) ?? []
  const extraList = extras.split(',').map(normalizePypiName).sort().join(',')
  const versionList = versions.split(',').sort().join(',')
  const specifier = (extraList && `[${extraList}]`) + versionList || '*'
  const condition = (marker.match(MARKER_TOKENS) ?? [])
    .map(token => token.replace(/^'(.*)'$/, '"$1"').replace(/\s+/, ' '))
    .join(' ')
    .replace(/\( ((?:(?! and | or |[()]).)*) \)/g, '$1')
    .replace(/(extra [!=]= )"([^"]*)"/g, (_, test, extra) => `${test}"${normalizePypiName(extra)}"`)
  return condition ? `${specifier}; ${condition}` : specifier
}
