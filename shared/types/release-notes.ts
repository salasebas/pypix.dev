import type { ProviderId } from '#shared/utils/git-providers'

export interface ReleaseLink {
  tag: string
  url: string
}

export type ReleaseNotes =
  | { status: 'unsupported' }
  | {
      status: 'unmatched'
      provider: ProviderId
      latest: ReleaseLink | null
    }
  | (ReleaseLink & {
      status: 'matched'
      provider: ProviderId
      markdown: string
      html: string
    })
