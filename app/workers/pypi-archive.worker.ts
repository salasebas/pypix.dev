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
  buildPypiFileTree,
  downloadPypiArchive,
  pickPypiInspectableFile,
  readPypiFile,
  type PypiFilePreference,
} from '#shared/pypi/archive'
import { getLanguageFromPath } from '#shared/utils/code-language'
import { normalizePypiName } from '#shared/utils/pypi'
import type {
  PackageFileTreeResponse,
  PackageFileContentResponse,
} from '#shared/types/npm-registry'

export interface ArchiveQuery {
  name: string
  version: string
  preference: PypiFilePreference
}
export type ArchiveRequest = ArchiveQuery & { id: number; path?: string }
export type ArchiveReply = {
  id: number
  result:
    | PackageFileTreeResponse
    | PackageFileContentResponse
    | { plain: PackageFileContentResponse }
    | null
}

const limits = { archive: 32 * 1024 * 1024, tar: 64 * 1024 * 1024, entries: 10_000 }
const release = v.object({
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

async function openArchive({ name, version, preference }: ArchiveQuery) {
  const project = encodeURIComponent(normalizePypiName(name))
  const response = await fetch(
    `https://pypi.org/pypi/${project}/${encodeURIComponent(version)}/json`,
    { credentials: 'omit' },
  )
  if (!response.ok) throw new Error('Cannot load PyPI release')
  const { urls } = v.parse(release, await response.json())
  const file = pickPypiInspectableFile(urls, preference)
  if (!file) throw new Error('No inspectable distribution')
  return downloadPypiArchive(file, limits)
}

let archive: ReturnType<typeof openArchive> | undefined
let highlighter: ReturnType<typeof createHighlighterCore> | undefined

async function inspect(request: ArchiveRequest) {
  const { name, version, path } = request
  archive ??= openArchive(request)
  const entries = await archive
  if (!path) return { package: name, version, tree: buildPypiFileTree(entries) }

  const data = await readPypiFile(entries, path)
  const binary = data.subarray(0, 1024).includes(0)
  const language = getLanguageFromPath(path)
  const content = binary ? '' : new TextDecoder().decode(data)
  const localLanguage = ['python', 'toml', 'json', 'text'].includes(language)
  let html = ''
  if (!binary) {
    highlighter ??= createHighlighterCore({
      langs: [python, toml, json],
      themes: [dark, adjustLightTheme(light)],
      engine: createJavaScriptRegexEngine(),
    })
    html = escapeRawGt(
      (await highlighter).codeToHtml(content, {
        lang: localLanguage ? language : 'text',
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: 'dark',
      }),
    ).replaceAll('</span>\n<span class="line">', '</span><span class="line">')
  }
  const result = {
    package: name,
    version,
    path,
    language,
    content,
    html,
    contentType: binary ? 'application/octet-stream' : 'text/plain; charset=utf-8',
    lines: content.split('\n').length,
  }
  return binary || localLanguage ? result : { plain: result }
}

self.addEventListener('message', async ({ data }: MessageEvent<ArchiveRequest>) => {
  const result = await inspect(data).catch(() => null)
  self.postMessage({ id: data.id, result } satisfies ArchiveReply, [])
})
