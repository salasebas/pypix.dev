import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectionIndicator } from '#components'

const OPTIONS = ['one', 'two']

async function mountGroup(sharedId?: string) {
  const selected = shallowRef('one')
  const id = shallowRef(sharedId)
  const page = shallowRef(0)
  const wrapper = await mountSuspended(
    defineComponent({
      setup: () => () =>
        h(
          'div',
          { key: page.value, style: 'display: flex' },
          OPTIONS.map(option =>
            h(
              'button',
              {
                key: option,
                style: 'position: relative; width: 100px; height: 20px',
                onClick: () => {
                  if (!id.value) selected.value = option
                },
              },
              [
                selected.value === option ? h(SelectionIndicator, { sharedId: id.value }) : null,
                option,
              ],
            ),
          ),
        ),
    }),
    { attachTo: document.body },
  )

  return {
    wrapper,
    async clickSecond(detail: number) {
      wrapper
        .findAll('button')[1]!
        .element.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
      await nextTick()
    },
    async openPageWithoutSelection() {
      selected.value = 'none'
      page.value++
      await nextTick()
    },
    async openSecondPage(nextId = sharedId) {
      selected.value = 'two'
      id.value = nextId
      page.value++
      await nextTick()
    },
  }
}

describe('SelectionIndicator', () => {
  let reducedMotion = false
  const animate = vi.fn<Element['animate']>()

  beforeEach(() => {
    reducedMotion = false
    animate.mockReset()
    vi.spyOn(Element.prototype, 'animate').mockImplementation(animate)
    const matchMedia = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation(query => {
      const list = matchMedia(query)
      const matches = query.includes('no-preference') && !reducedMotion
      return Object.defineProperty(list, 'matches', { value: matches })
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('slides from the previous option after a pointer selection', async () => {
    const { wrapper, clickSecond } = await mountGroup()
    expect(animate).not.toHaveBeenCalled()

    await clickSecond(1)

    expect(animate).toHaveBeenCalledExactlyOnceWith(
      [{ transform: 'translateX(-100px) scaleX(1)' }, { transform: 'none' }],
      expect.anything(),
    )
    wrapper.unmount()
  })

  it.each([
    { name: 'a keyboard selection', detail: 0, reduced: false },
    { name: 'a pointer selection with reduced motion', detail: 1, reduced: true },
  ])('moves instantly after $name', async ({ detail, reduced }) => {
    reducedMotion = reduced
    const { wrapper, clickSecond } = await mountGroup()

    await clickSecond(detail)

    expect(wrapper.findAll('button')[1]!.find('[aria-hidden="true"]').exists()).toBe(true)
    expect(animate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    {
      name: 'slides across remounted groups that share an id',
      id: 'related',
      nextId: 'related',
      calls: 1,
    },
    { name: 'does not slide into an unrelated group', id: 'unrelated', nextId: 'other', calls: 0 },
  ])('$name', async ({ id, nextId, calls }) => {
    const { wrapper, clickSecond, openSecondPage } = await mountGroup(id)

    await clickSecond(1)
    await openSecondPage(nextId)

    expect(animate).toHaveBeenCalledTimes(calls)
    wrapper.unmount()
  })

  it('moves instantly when a key press follows a click, even while no option is selected', async () => {
    const { wrapper, clickSecond, openPageWithoutSelection, openSecondPage } =
      await mountGroup('key-press')

    await clickSecond(1)
    await openPageWithoutSelection()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))
    await openSecondPage()

    expect(animate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('continues from where an interrupted slide was when the page changed', async () => {
    const { wrapper, clickSecond, openSecondPage } = await mountGroup('interrupted')

    await clickSecond(1)
    wrapper.find<HTMLElement>('[aria-hidden="true"]').element.style.translate = '40px'
    await openSecondPage()

    expect(animate).toHaveBeenCalledExactlyOnceWith(
      [{ transform: 'translateX(-60px) scaleX(1)' }, { transform: 'none' }],
      expect.anything(),
    )
    wrapper.unmount()
  })
})
