import type { RouteLocationRaw } from 'vue-router'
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
