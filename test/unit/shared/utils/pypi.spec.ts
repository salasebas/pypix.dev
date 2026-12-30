import { describe, expect, it } from 'vitest'
import { isPypiPrerelease } from '#shared/utils/pypi'

describe('isPypiPrerelease', () => {
  it.each(['3.0rc1', '2.33.0rc1', '1.0a1', '1.0b2', '1.0.dev3', '1.0-beta.1', '1.0alpha', '1.0c1'])(
    'flags %s',
    version => {
      expect(isPypiPrerelease(version)).toBe(true)
    },
  )

  it.each(['2.32.5', '1.0.post1', '2024.1', '1!2.0', '2.5.0+cu121', '1.0+dev', '0.28.1'])(
    'accepts %s as a final release',
    version => {
      expect(isPypiPrerelease(version)).toBe(false)
    },
  )
})
