import { expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'

it('tracks headings that render after the outline is known', async () => {
  const isRendered = shallowRef(false)
  const toc = shallowRef([{ id: 'late-heading', text: 'Late', depth: 2 }])
  const component = await mountSuspended(
    defineComponent({
      setup() {
        const content = useTemplateRef('content')
        const { activeId } = useActiveTocItem(toc, content)
        return () =>
          h('div', { 'data-active': activeId.value }, [
            isRendered.value
              ? h('article', { ref: 'content', style: 'padding-top: 100px' }, [
                  h('h2', { id: 'late-heading' }, 'Late'),
                ])
              : null,
          ])
      },
    }),
    { attachTo: document.body },
  )

  isRendered.value = true
  await vi.waitFor(() => expect(component.attributes('data-active')).toBe('late-heading'))
  component.unmount()
})
