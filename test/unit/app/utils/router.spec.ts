import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { getCodeUrl } from '~/utils/router'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/package-code/:org?/:packageName/v/:version/:filePath(.*)?', component: {} }],
})

describe('getCodeUrl', () => {
  it.each(['tests/img_#1.png', 'src/what?.py', 'data/foo %d bar/file', 'docs/a+b@c&d=é.txt'])(
    'opens %s from the requested distribution',
    filePath => {
      const { params, query, hash } = router.resolve(
        getCodeUrl({ packageName: 'demo', version: '1.0', filePath, filePreference: 'dumb' }),
      )

      expect(params).toMatchObject({ packageName: 'demo', version: '1.0', filePath })
      expect(query).toEqual({ filePreference: 'dumb' })
      expect(hash).toBe('')
    },
  )

  it('leaves the distribution out when none was requested', () => {
    const release = { packageName: 'demo', version: '1.0' }

    expect(getCodeUrl(release)).toBe('/package-code/demo/v/1.0')
    expect(getCodeUrl({ ...release, filePreference: 'all' })).toBe('/package-code/demo/v/1.0')
  })
})
