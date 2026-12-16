// TODO(serhalp): Extract most of this module to https://github.com/unjs/std-env.

import { simpleGit } from 'simple-git'
import * as process from 'node:process'

import { version as packageVersion } from '../package.json'
import { getNextVersion } from '../scripts/next-version'

const isPR = process.env.PULL_REQUEST === 'true'
const prNumber = process.env.REVIEW_ID || null
const gitBranch = process.env.BRANCH
const context = process.env.AMPLIFY_ENVIRONMENT_NAME || process.env.CONTEXT
const isPreview = isPR || (context && context !== 'production')
export const isProduction = context === 'production'
export const getPreviewUrl = () => (isPreview ? process.env.URL : undefined)
export const getProductionUrl = () => (isProduction ? process.env.URL : undefined)

const git = simpleGit()
async function getGitInfo() {
  let branch
  try {
    branch = gitBranch || (await git.revparse(['--abbrev-ref', 'HEAD']))
  } catch {
    branch = 'unknown'
  }

  let commit
  try {
    commit = process.env.COMMIT_REF || (await git.revparse(['HEAD']))
  } catch {
    commit = 'unknown'
  }

  let shortCommit
  try {
    if (commit && commit !== 'unknown') {
      shortCommit = commit.slice(0, 7)
    } else {
      shortCommit = await git.revparse(['--short=7', 'HEAD'])
    }
  } catch {
    shortCommit = 'unknown'
  }

  return { branch, commit, shortCommit }
}

export async function getFileLastUpdated(path: string) {
  try {
    // Get ISO date of last commit for file
    const date = await git.log(['-1', '--format=%cI', '--', path])
    return date.latest?.date || new Date().toISOString()
  } catch {
    return new Date().toISOString()
  }
}

/**
 * Resolves the **next** version by analysing conventional commits since the
 * last reachable `v*` tag.  Delegates to {@link getNextVersion} which is also
 * used by the `release-tag` and `release-pr` GitHub Actions workflows so the
 * version shown in the UI matches the tag that will be created *after* deploy.
 *
 * Falls back to `package.json` when git is unavailable (e.g. shallow clone).
 */
export async function getVersion() {
  try {
    const { next } = await getNextVersion()
    return next
  } catch {
    return packageVersion
  }
}

export async function getEnv(isDevelopment: boolean) {
  const [{ commit, shortCommit, branch }, version] = await Promise.all([getGitInfo(), getVersion()])
  const env = isDevelopment ? 'dev' : isPreview ? 'preview' : 'release'
  const previewUrl = getPreviewUrl()
  const productionUrl = getProductionUrl()
  return {
    version,
    commit,
    shortCommit,
    branch,
    env,
    previewUrl,
    productionUrl,
    prNumber,
  } as const
}
