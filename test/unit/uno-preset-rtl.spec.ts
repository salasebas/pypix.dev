import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { presetRtl, resetRtlWarnings } from '../../uno-preset-rtl'
import { createGenerator, presetWind4 } from 'unocss'

describe('uno-preset-rtl', () => {
  let warnSpy: MockInstance

  beforeEach(() => {
    resetRtlWarnings()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('rtl rules replace css styles correctly', async () => {
    const uno = await createGenerator({
      presets: [presetWind4(), presetRtl()],
    })

    const { getLayers } = await uno.generate(
      'left-0 right-0 pl-1 ml-1 pr-1 mr-1 text-left text-right border-l border-r rounded-l rounded-r sm:pl-2 hover:text-right position-left-4',
    )

    expect(getLayers(undefined, ['theme', 'base'])).toMatchInlineSnapshot(`
      "/* layer: shortcuts */
      .text-left{text-align:start;--x-rtl-start:"text-left -> text-start";}
      .text-right{text-align:end;--x-rtl-end:"text-right -> text-end";}
      .hover\\:text-right:hover{text-align:end;--x-rtl-end:"hover:text-right -> hover:text-end";}
      /* layer: default */
      .pl-1{padding-inline-start:calc(var(--spacing) * 1);}
      .pr-1{padding-inline-end:calc(var(--spacing) * 1);}
      .ml-1{margin-inline-start:calc(var(--spacing) * 1);}
      .mr-1{margin-inline-end:calc(var(--spacing) * 1);}
      .left-0{inset-inline-start:calc(var(--spacing) * 0);}
      .position-left-4{inset-inline-start:calc(var(--spacing) * 4);}
      .right-0{inset-inline-end:calc(var(--spacing) * 0);}
      .rounded-l{border-end-start-radius:0.25rem;border-start-start-radius:0.25rem;}
      .rounded-r{border-start-end-radius:0.25rem;border-end-end-radius:0.25rem;}
      .border-l{border-inline-start-width:1px;}
      .border-r{border-inline-end-width:1px;}
      @media (min-width: 40rem){
      .sm\\:pl-2{padding-inline-start:calc(var(--spacing) * 2);}
      }"
    `)

    const warnings = warnSpy.mock.calls.flat()
    expect(warnings.toSorted()).toMatchInlineSnapshot(`
      [
        "[RTL] Avoid using 'border-l', use 'border-is' instead, or 'force-border-l' to keep physical direction.",
        "[RTL] Avoid using 'border-r', use 'border-ie' instead, or 'force-border-r' to keep physical direction.",
        "[RTL] Avoid using 'hover:text-right', use 'hover:text-end' instead, or 'force-hover:text-right' to keep physical direction.",
        "[RTL] Avoid using 'left-0', use 'inset-is-0' instead, or 'force-left-0' to keep physical direction.",
        "[RTL] Avoid using 'ml-1', use 'ms-1' instead, or 'force-ml-1' to keep physical direction.",
        "[RTL] Avoid using 'mr-1', use 'me-1' instead, or 'force-mr-1' to keep physical direction.",
        "[RTL] Avoid using 'pl-1', use 'ps-1' instead, or 'force-pl-1' to keep physical direction.",
        "[RTL] Avoid using 'position-left-4', use 'inset-is-4' instead, or 'force-position-left-4' to keep physical direction.",
        "[RTL] Avoid using 'pr-1', use 'pe-1' instead, or 'force-pr-1' to keep physical direction.",
        "[RTL] Avoid using 'right-0', use 'inset-ie-0' instead, or 'force-right-0' to keep physical direction.",
        "[RTL] Avoid using 'rounded-l', use 'rounded-is' instead, or 'force-rounded-l' to keep physical direction.",
        "[RTL] Avoid using 'rounded-r', use 'rounded-ie' instead, or 'force-rounded-r' to keep physical direction.",
        "[RTL] Avoid using 'sm:pl-2', use 'sm:ps-2' instead, or 'force-sm:pl-2' to keep physical direction.",
        "[RTL] Avoid using 'text-left', use 'text-start' instead, or 'force-text-left' to keep physical direction.",
        "[RTL] Avoid using 'text-right', use 'text-end' instead, or 'force-text-right' to keep physical direction.",
      ]
    `)
  })

  it('force-* (non rtl rules) use original css styles correctly', async () => {
    const uno = await createGenerator({
      presets: [presetWind4(), presetRtl()],
    })

    const { getLayers } = await uno.generate(
      'force-left-0 force-right-0 force-pl-1 force-ml-1 force-pr-1 force-mr-1 force-text-left force-text-right force-border-l force-border-r force-rounded-l force-rounded-r sm:force-pl-2 hover:force-text-right force-position-left-4',
    )

    expect(getLayers(undefined, ['theme', 'base'])).toMatchInlineSnapshot(`
      "/* layer: default */
      .force-pl-1{padding-left:0.25rem;}
      .force-pr-1{padding-right:0.25rem;}
      .force-ml-1{margin-left:0.25rem;}
      .force-mr-1{margin-right:0.25rem;}
      .force-left-0{left:0;}
      .force-position-left-4{left:1rem;}
      .force-right-0{right:0;}
      .force-text-left{text-align:left;}
      .force-text-right{text-align:right;}
      .hover\\:force-text-right:hover{text-align:right;}
      .force-rounded-l{border-top-left-radius:0.25rem;border-bottom-left-radius:0.25rem;}
      .force-rounded-r{border-top-right-radius:0.25rem;border-bottom-right-radius:0.25rem;}
      .force-border-l{border-left-width:1px;}
      .force-border-r{border-right-width:1px;}
      @media (min-width: 40rem){
      .sm\\:force-pl-2{padding-left:0.5rem;}
      }"
    `)

    const warnings = warnSpy.mock.calls.flat()
    expect(warnings).toMatchInlineSnapshot(`[]`)
  })
})
