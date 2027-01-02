import type { RouteLocationRaw } from 'vue-router'
import type { PypiFilePreference } from '#shared/pypi/archive'
import { splitPackageName } from '~/utils/package-name'

export function packageRoute(
  packageName: string,
  version?: string | null,
  hash?: string,
): RouteLocationRaw {
  const { org, name } = splitPackageName(packageName)

  if (version) {
    return {
      name: 'package-version',
      params: {
        org: org || null,
        name,
        // remove spaces to be correctly resolved by router
        version: version.replace(/\s+/g, ''),
      },
      hash,
    }
  }

  return {
    name: 'package',
    params: {
      org: org || null,
      name,
    },
  }
}

/** Full version history page (`/package/.../versions`) */
export function packageVersionsRoute(
  packageName: string,
  version?: string | null,
): RouteLocationRaw {
  const [org, name = ''] = packageName.startsWith('@') ? packageName.split('/') : ['', packageName]
  return {
    name: 'package-versions',
    params: { org: org || null, name },
    ...(version && { query: { version } }),
  }
}

export function packageStatsRoute(packageName: string, version: string): RouteLocationRaw {
  const { org, name } = splitPackageName(packageName)
  return { name: 'stats', params: { org: org || null, packageName: name, version } }
}

export function diffRoute(
  packageName: string,
  fromVersion: string,
  toVersion: string,
): RouteLocationRaw {
  const { org, name } = splitPackageName(packageName)

  return {
    name: 'diff',
    params: {
      org: org || null,
      packageName: name,
      versionRange: `${fromVersion}...${toVersion}`,
    },
  }
}

export function encodeFilePath(path: string): string {
  return encodeURI(path).replace(/[?#]/g, encodeURIComponent)
}

export function getCodeUrl(args: {
  org?: string
  packageName: string
  version: string
  filePath?: string
  filePreference?: PypiFilePreference
}): string {
  const packagePath = args.org ? `${args.org}/${args.packageName}` : args.packageName
  const base = `/package-code/${packagePath}/v/${args.version}`
  const url = args.filePath ? `${base}/${encodeFilePath(args.filePath)}` : base
  return args.filePreference && args.filePreference !== 'all'
    ? `${url}?filePreference=${args.filePreference}`
    : url
}
