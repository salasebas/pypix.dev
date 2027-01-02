import { expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { PaginationControls } from '#components'
import { chooseOption } from '~~/test/nuxt/helpers/select'

it('returns to the first page together with a new page size', async () => {
  const component = await mountSuspended(PaginationControls, {
    props: { totalItems: 500, mode: 'paginated', pageSize: 25, currentPage: 3 },
  })
  await chooseOption(component, '#page-size', '50 / page')
  expect(component.emitted('update:pageSize')).toEqual([[50]])
  expect(component.emitted('update:currentPage')).toEqual([[1]])
})
