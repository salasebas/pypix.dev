import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { presetA11y, resetA11yWarnings } from '../../uno-preset-a11y'
import { createGenerator, presetWind4 } from 'unocss'

describe('uno-preset-a11y', () => {
  let warnSpy: MockInstance

  beforeEach(() => {
    resetA11yWarnings()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('a11y rules generate font-size and warn correctly', async () => {
    const uno = await createGenerator({
      presets: [presetWind4(), presetA11y()],
    })

    const { getLayers } = await uno.generate(
      'text-[11px] text-[10px] text-[9px] text-[8px] text-[12px] text-[1.5em]',
    )

    expect(getLayers(undefined, ['theme', 'base'])).toMatchInlineSnapshot(`
      "/* layer: default */
      .text-\\[10px\\]{font-size:10px;}
      .text-\\[11px\\]{font-size:11px;}
      .text-\\[12px\\]{font-size:12px;}
      .text-\\[8px\\]{font-size:8px;}
      .text-\\[9px\\]{font-size:9px;}
      .text-\\[1\\.5em\\]{font-size:1.5em;}"
    `)

    const warnings = warnSpy.mock.calls.flat()
    expect(warnings).toMatchInlineSnapshot(`
      [
        "[a11y] Avoid using 'text-[11px]', use 'text-2xs' instead.",
        "[a11y] Avoid using 'text-[10px]', use 'text-3xs' instead.",
        "[a11y] Avoid using 'text-[9px]', use 'text-4xs' instead.",
        "[a11y] Avoid using 'text-[8px]', use 'text-5xs' instead.",
        "[a11y] Avoid using 'text-[12px]', use text-<size> classes or rem values instead of custom values.",
        "[a11y] Avoid using 'text-[1.5em]', use text-<size> classes or rem values instead of custom values.",
      ]
    `)
  })

  it('when checker is provided, checker is called and no console.warn', async () => {
    const collected: Array<[string, string]> = []
    const checker = (warning: string, rule: string) => {
      collected.push([warning, rule])
    }

    const uno = await createGenerator({
      presets: [presetWind4(), presetA11y(checker)],
    })

    const { getLayers } = await uno.generate('text-[11px] text-[12px] text-[1.5em]')

    expect(getLayers(undefined, ['theme', 'base'])).toMatchInlineSnapshot(`
      "/* layer: default */
      .text-\\[11px\\]{font-size:11px;}
      .text-\\[12px\\]{font-size:12px;}
      .text-\\[1\\.5em\\]{font-size:1.5em;}"
    `)

    expect(warnSpy).not.toHaveBeenCalled()
    expect(collected).toMatchInlineSnapshot(`
      [
        [
          "[a11y] Avoid using 'text-[11px]', use 'text-2xs' instead.",
          "text-[11px]",
        ],
        [
          "[a11y] Avoid using 'text-[12px]', use text-<size> classes or rem values instead of custom values.",
          "text-[12px]",
        ],
        [
          "[a11y] Avoid using 'text-[1.5em]', use text-<size> classes or rem values instead of custom values.",
          "text-[1.5em]",
        ],
      ]
    `)
  })
})
