import { rcompare } from '@renovatebot/pep440'
import type {
  DependencyResolution,
  ResolutionEnvironment,
  ResolvedRelease,
} from '../types/dependency-resolution'
import { normalizePypiName } from '../utils/pypi'
import {
  assertSpecifier,
  matchesMarker,
  matchesSpecifier,
  UnsupportedMetadataError,
} from './environment'

export interface Candidate {
  version: string
  isPrerelease: boolean
  isYanked: boolean
  loadRequirements: () => Promise<string[]>
}

/** Lists the releases of a project that the target environment can install. */
export type LoadCandidates = (name: string) => Promise<Candidate[]>

interface Requirement {
  name: string
  extras: string[]
  specifier: string
  marker: string
}

interface Constraint extends Requirement {
  origins: ReadonlySet<string>
}

interface Selection {
  version: string
  requirements: Requirement[]
  extras: ReadonlySet<string>
}

interface State {
  constraints: Constraint[]
  selections: ReadonlyMap<string, Selection>
}

type Outcome = { selections: State['selections'] } | { conflict: ReadonlySet<string> }

const MAX_ATTEMPTS = 2000
const CONFLICTS_BEFORE_PRIORITY = 5

class ReprioritizeError extends Error {}

function parseRequirement(raw: string): Requirement {
  const separator = `${raw};`.indexOf(';')
  const requirement = raw.slice(0, separator).replace(/\s/g, '')
  const name = requirement.match(/^[\w.-]+/)?.[0]
  if (!name) throw new UnsupportedMetadataError(`Cannot parse requirement: ${raw}`)
  const [brackets = '', extras = ''] = requirement.slice(name.length).match(/^\[([^\]]*)\]/) ?? []
  return {
    name: normalizePypiName(name),
    extras: extras.split(',').map(normalizePypiName).filter(Boolean),
    specifier: requirement
      .slice(name.length + brackets.length)
      .replace(/^\((.*)\)$/, '$1')
      .replace(/,$/, ''),
    marker: raw.slice(separator + 1).trim(),
  }
}

export async function resolveDependencies(
  root: ResolvedRelease,
  environment: ResolutionEnvironment,
  loadCandidates: LoadCandidates,
): Promise<DependencyResolution> {
  const rootName = normalizePypiName(root.name)
  const prioritized = new Set<string>()
  const conflictCounts = new Map<string, number>()
  let attempts = 0
  let lastConflict = rootName

  function isActive({ marker }: Requirement, extra?: string) {
    return !marker || matchesMarker(marker, environment, extra)
  }

  function requirementsFor({ requirements }: Selection, extra: string) {
    return requirements.filter(item => !isActive(item) && isActive(item, extra))
  }

  function constrain(state: State, added: Constraint[]): State | { conflict: Set<string> } {
    const constraints = [...state.constraints]
    const selections = new Map(state.selections)
    const queue = [...added]
    for (const constraint of queue) {
      assertSpecifier(constraint.specifier)
      constraints.push(constraint)
      const { name, origins } = constraint
      const selection = selections.get(name)
      if (!selection) continue
      if (!matchesSpecifier(selection.version, constraint.specifier))
        return { conflict: new Set([name, ...origins]) }
      const extras = constraint.extras.filter(extra => !selection.extras.has(extra))
      if (!extras.length) continue
      selections.set(name, { ...selection, extras: new Set([...selection.extras, ...extras]) })
      for (const extra of extras) {
        for (const item of requirementsFor(selection, extra))
          queue.push({ ...item, origins: new Set([name, ...origins]) })
      }
    }
    return { constraints, selections }
  }

  function select(state: State, name: string, version: string, requirements: Requirement[]) {
    const selection: Selection = { version, requirements, extras: new Set() }
    const origins = new Set([name])
    const constraints = state.constraints.filter(item => item.name === name)
    return constrain(
      {
        constraints: state.constraints.filter(item => item.name !== name),
        selections: new Map(state.selections).set(name, selection),
      },
      [
        ...constraints,
        ...requirements.flatMap(item => (isActive(item) ? { ...item, origins } : [])),
      ],
    )
  }

  function pickNext({ constraints, selections }: State): string | undefined {
    const open = constraints.filter(item => !selections.has(item.name))
    const next =
      open.find(item => prioritized.has(item.name)) ??
      open.find(item => /^==[^*,]+$/.test(item.specifier)) ??
      open[0]
    return next?.name
  }

  function recordConflict(name: string) {
    lastConflict = name
    const count = (conflictCounts.get(name) ?? 0) + 1
    conflictCounts.set(name, count)
    if (count < CONFLICTS_BEFORE_PRIORITY || name === rootName || prioritized.has(name)) return
    prioritized.add(name)
    throw new ReprioritizeError()
  }

  function prefetch({ constraints, selections }: State) {
    for (const { name } of constraints) {
      if (!selections.has(name)) loadCandidates(name).catch(() => {})
    }
  }

  async function search(state: State): Promise<Outcome> {
    const name = pickNext(state)
    if (!name) return { selections: state.selections }
    prefetch(state)

    const constraints = state.constraints.filter(item => item.name === name)
    const conflict = new Set(constraints.flatMap(item => [...item.origins]))
    const candidates = (await loadCandidates(name))
      .filter(
        ({ version, isYanked }) =>
          (!isYanked || name === rootName) &&
          constraints.every(item => matchesSpecifier(version, item.specifier)),
      )
      .sort(
        (a, b) => Number(a.isPrerelease) - Number(b.isPrerelease) || rcompare(a.version, b.version),
      )
    if (!candidates.length) lastConflict = name

    for (const { version, loadRequirements } of candidates) {
      if (++attempts > MAX_ATTEMPTS)
        throw new UnsupportedMetadataError('Too many candidate versions')
      const requirements = (await loadRequirements()).map(parseRequirement)
      const next = select(state, name, version, requirements)
      if ('conflict' in next) recordConflict(name)
      const outcome = 'conflict' in next ? next : await search(next)
      if ('selections' in outcome || !outcome.conflict.has(name)) return outcome
      for (const origin of outcome.conflict) {
        if (origin !== name) conflict.add(origin)
      }
    }
    return { conflict }
  }

  const initial: State = {
    constraints: [
      {
        name: rootName,
        extras: environment.extras,
        specifier: `==${root.version}`,
        marker: '',
        origins: new Set(),
      },
    ],
    selections: new Map(),
  }

  for (;;) {
    try {
      const outcome = await search(initial)
      if ('conflict' in outcome) return { status: 'unsatisfiable', conflict: lastConflict }
      const packages = Array.from(outcome.selections, ([name, { version }]) => ({ name, version }))
      return { status: 'resolved', packages: packages.filter(item => item.name !== rootName) }
    } catch (error) {
      if (error instanceof UnsupportedMetadataError) return { status: 'incomplete' }
      if (!(error instanceof ReprioritizeError)) throw error
    }
  }
}
