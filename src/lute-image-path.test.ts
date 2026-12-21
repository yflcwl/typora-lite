// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeAll, describe, expect, it } from 'vitest'

interface LuteInstance {
  SetVditorIR(enable: boolean): void
  Md2VditorIRDOM(markdown: string): string
  VditorIRDOM2Md(html: string): string
}

let lute: LuteInstance

describe('Lute IR image path parsing', () => {
  beforeAll(() => {
    const code = readFileSync(
      new URL('../public/vditor/dist/js/lute/lute.min.js', import.meta.url),
      'utf8',
    )
    const require = createRequire(import.meta.url)
    const moduleShim = { exports: {} }
    new Function('module', 'exports', 'require', code)(
      moduleShim,
      moduleShim.exports,
      require,
    )
    const Lute = (globalThis as unknown as { Lute: { New(): LuteInstance } }).Lute
    lute = Lute.New()
    lute.SetVditorIR(true)
  })

  it('extracts_angle_bracket_paths_and_titles_into_marker_link', () => {
    const spaced = lute.Md2VditorIRDOM('![alt](<./My Notes.assets/a b.png>)')
    expect(spaced).toContain('vditor-ir__marker--link">./My Notes.assets/a b.png<')
    expect(spaced).toContain('<img src="./My Notes.assets/a b.png"')

    const titled = lute.Md2VditorIRDOM('![alt](./a.png "title")')
    expect(titled).toContain('vditor-ir__marker--link">./a.png<')
  })

  it('roundtrips_sanitized_generated_image_paths_stably', () => {
    const markdown = '![photo](./My_Notes__1_.assets/photo.png)'
    const dom = lute.Md2VditorIRDOM(markdown)
    expect(dom).toContain('data-type="img"')
    expect(dom).toContain('vditor-ir__marker--link">./My_Notes__1_.assets/photo.png<')
    expect(lute.VditorIRDOM2Md(dom)).toBe(`${markdown}\n`)
  })
})
