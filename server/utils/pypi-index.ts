import { PYPI_BASE } from '#shared/utils/constants'
import { normalizePypiName } from '#shared/utils/pypi'

export interface PypiIndexFile {
  'filename': string
  'hashes': { sha256?: string }
  'core-metadata'?: boolean | { sha256?: string }
  'provenance'?: string | null
}

interface PypiIndex {
  'project-status'?: { status: string; reason?: string | null }
  'files': PypiIndexFile[]
}

export const fetchPypiIndex = defineCachedFunction(
  async (name: string) => {
    const project = normalizePypiName(name)
    if (!/^[a-z0-9-]+$/.test(project)) throw createError({ statusCode: 404 })
    const index = await $fetch<PypiIndex>(`${PYPI_BASE}/simple/${project}/`, {
      headers: { Accept: 'application/vnd.pypi.simple.v1+json' },
      timeout: 15000,
      retry: 0,
    })
    return {
      status: index['project-status'] ?? null,
      files: index.files.map(file => ({
        'filename': file.filename,
        'hashes': file.hashes,
        'core-metadata': file['core-metadata'],
        'provenance': file.provenance,
      })),
    }
  },
  { name: 'pypi-index', maxAge: 300, getKey: normalizePypiName },
)
