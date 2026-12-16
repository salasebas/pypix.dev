export interface PypiRequirement {
  name: string | null
  raw: string
  optional: boolean
}

export interface PypiAdvisory {
  ids: string[]
  summary: string | null
  fixedIn: string[]
  sources: { id: string; link: string | null; withdrawn: string | null }[]
}

export interface PypiRelease {
  distributionSize?: number
  distributionFilename?: string
  requirements: PypiRequirement[] | null
  extras: string[]
  urls: Record<string, string>
  classifiers: string[]
  platforms: string[]
  licenseFiles: string[]
  licenseExpression: string | null
  dynamic: string[]
  contentType: string | null
  ownership: { organization: string | null; roles: { user: string; role: string }[] } | null
  advisories: PypiAdvisory[] | null
}
