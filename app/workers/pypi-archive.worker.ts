import { adjustLightTheme, escapeRawGt } from '#shared/code/shiki'
import * as v from 'valibot'
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import python from '@shikijs/langs/python'
import toml from '@shikijs/langs/toml'
import json from '@shikijs/langs/json'
import dark from '@shikijs/themes/github-dark'
import light from '@shikijs/themes/github-light'
import {
  ArchiveError,
  buildPypiFileTree,
  openPypiArchives,
  readPypiFile,
  type PypiArchiveEntry,
  type PypiFilePreference,
} from '#shared/pypi/archive'
import { comparePypiReleases, diffPypiFile, isBinary } from '#shared/pypi/compare'
import { getLanguageFromPath } from '#shared/utils/code-language'
import { countDiffStats, insertSkipBlocks, type DiffOptions } from '#shared/utils/diff'
import { normalizePypiName } from '#shared/utils/pypi'
import type { CompareResponse, FileDiffResponse } from '#shared/types/compare'
import type {
  PackageFileTreeResponse,
  PackageFileContentResponse,
} from '#shared/types/npm-registry'

export interface ArchiveQuery {
  name: string
  version: string
  preference: PypiFilePreference
}
export interface ComparisonQuery {
  name: string
  from: string
  to: string
  preference: PypiFilePreference
}
export interface ArchiveResults {
  tree: PackageFileTreeResponse
  file: { content: PackageFileContentResponse; highlighted: boolean }
  comparison: CompareResponse
  fileDiff: FileDiffResponse
}
export type ArchiveRequest = { id: number } & (
  | ({ kind: 'tree' } & ArchiveQuery)
  | ({ kind: 'file'; path: string } & ArchiveQuery)
  | ({ kind: 'comparison' } & ComparisonQuery)
  | ({ kind: 'fileDiff'; path: string; options: DiffOptions } & ComparisonQuery)
)
export type ArchiveOutcome<Result = ArchiveResults[keyof ArchiveResults]> =
  | { result: Result }
  | { status: number }
export type ArchiveReply = { id: number } & ArchiveOutcome

const limits = { archive: 32 * 1024 * 1024, tar: 64 * 1024 * 1024, entries: 10_000 }
const releaseSchema = v.object({
  info: v.object({ requires_dist: v.nullish(v.array(v.string())) }),
  urls: v.array(
    v.object({
      filename: v.string(),
      packagetype: v.string(),
      url: v.string(),
      size: v.number(),
      yanked: v.boolean(),
    }),
  ),
})

async function fetchRelease(name: string, version: string) {
  const project = encodeURIComponent(normalizePypiName(name))
  const response = await fetch(
    `https://pypi.org/pypi/${project}/${encodeURIComponent(version)}/json`,
    { credentials: 'omit' },
  )
  if (!response.ok) throw new ArchiveError(response.status, 'Cannot load PyPI release')
  const { info, urls } = v.parse(releaseSchema, await response.json())
  return { version, requiresDist: info.requires_dist, urls }
}

async function openReleases(name: string, versions: string[], preference: PypiFilePreference) {
  const releases = await Promise.all(versions.map(version => fetchRelease(name, version)))
  const { distribution, archives } = await openPypiArchives(
    releases.map(release => release.urls),
    preference,
    limits,
  )
  return {
    distribution,
    archives,
    releases: releases.map((release, index) => ({ ...release, entries: archives[index]! })),
  }
}

let opened: ReturnType<typeof openReleases> | undefined
let highlighter: ReturnType<typeof createHighlighterCore> | undefined

const HIGHLIGHTED_LANGUAGES = new Set(['python', 'toml', 'json'])

async function highlight(content: string, lang: string) {
  highlighter ??= createHighlighterCore({
    langs: [python, toml, json],
    themes: [dark, adjustLightTheme(light)],
    engine: createJavaScriptRegexEngine(),
  })
  return (await highlighter).codeToHtml(content, {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: 'dark',
  })
}

async function readFile(
  { name, version }: ArchiveQuery,
  entries: PypiArchiveEntry[],
  path: string,
): Promise<ArchiveResults['file']> {
  const data = await readPypiFile(entries, path)
  const binary = isBinary(data)
  const language = getLanguageFromPath(path)
  const content = binary ? '' : new TextDecoder().decode(data)
  const highlightable = HIGHLIGHTED_LANGUAGES.has(language)
  let html = ''
  if (!binary) {
    html = escapeRawGt(await highlight(content, highlightable ? language : 'text')).replaceAll(
      '</span>\n<span class="line">',
      '</span><span class="line">',
    )
  }
  return {
    highlighted: binary || highlightable || language === 'text',
    content: {
      package: name,
      version,
      path,
      language,
      content,
      html,
      contentType: binary ? 'application/octet-stream' : 'text/plain; charset=utf-8',
      lines: content.split('\n').length,
    },
  }
}

async function diffFile(
  { name, from, to }: ComparisonQuery,
  [previous, next]: PypiArchiveEntry[][],
  path: string,
  options: DiffOptions,
): Promise<FileDiffResponse> {
  const { type, binary, hunks } = await diffPypiFile(previous!, next!, path, options)
  const language = getLanguageFromPath(path)
  if (HIGHLIGHTED_LANGUAGES.has(language)) {
    for (const segment of hunks.flatMap(hunk => hunk.lines.flatMap(line => line.content))) {
      const html = await highlight(segment.value || ' ', language)
      segment.html = html.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1]
    }
  }
  return {
    package: name,
    from,
    to,
    path,
    type,
    binary,
    hunks: insertSkipBlocks(hunks),
    stats: countDiffStats(hunks),
  }
}

async function inspect(request: ArchiveRequest): Promise<ArchiveResults[keyof ArchiveResults]> {
  const { name, preference } = request
  const versions = 'version' in request ? [request.version] : [request.from, request.to]
  opened ??= openReleases(name, versions, preference)
  const { distribution, archives, releases } = await opened
  switch (request.kind) {
    case 'tree':
      return { package: name, version: request.version, tree: buildPypiFileTree(archives[0]!) }
    case 'file':
      return readFile(request, archives[0]!, request.path)
    case 'comparison':
      return comparePypiReleases(name, releases[0]!, releases[1]!, distribution)
    case 'fileDiff':
      return diffFile(request, archives, request.path, request.options)
  }
}

self.addEventListener('message', async ({ data }: MessageEvent<ArchiveRequest>) => {
  const outcome = await inspect(data).then(
    result => ({ result }),
    (error: unknown) => ({ status: error instanceof ArchiveError ? error.statusCode : 502 }),
  )
  self.postMessage({ id: data.id, ...outcome } satisfies ArchiveReply, [])
})
