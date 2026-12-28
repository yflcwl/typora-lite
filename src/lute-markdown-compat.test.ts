// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  addBoldParseSentinels,
  convertUnparsedBoldHtml,
  installLuteMarkdownCompat,
  type LuteMarkdownCompatTarget,
} from './lute-markdown-compat'

describe('lute markdown compatibility', () => {
  it('converts raw punctuation-adjacent bold text into a vditor strong node', () => {
    const html =
      '<p data-block="0">包下的**对于 ReentrantLock：**state 表示锁</p>'
    const output = convertUnparsedBoldHtml(html)
    const template = document.createElement('template')
    template.innerHTML = output
    const strongNode = template.content.querySelector(
      'span.vditor-ir__node[data-type="strong"]',
    ) as HTMLElement
    expect(strongNode).not.toBeNull()
    expect(strongNode.querySelector('strong')?.textContent).toBe(
      '对于 ReentrantLock：',
    )
    expect(strongNode.querySelectorAll('.vditor-ir__marker--bi')).toHaveLength(2)
    expect(template.content.textContent).toBe(
      '包下的**对于 ReentrantLock：**state 表示锁',
    )
  })

  it('leaves bold inside code blocks and parsed strong nodes untouched', () => {
    const codeHtml =
      '<div class="vditor-ir__node" data-type="code-block"><pre><code>**对于 ReentrantLock：**state</code></pre></div>'
    expect(convertUnparsedBoldHtml(codeHtml)).toBe(codeHtml)
    const parsed =
      '<p><span data-type="strong" class="vditor-ir__node"><span class="vditor-ir__marker">**</span><strong>已加粗</strong><span class="vditor-ir__marker">**</span></span>文本</p>'
    expect(convertUnparsedBoldHtml(parsed)).toBe(parsed)
  })

  it('adds a parse sentinel after raw bold in html split by wbr', () => {
    const html =
      '<p data-block="0">**对于 Reentrant<wbr>Lock：**state 表示锁</p>'
    const prepared = addBoldParseSentinels(html)
    expect(prepared.changed).toBe(true)
    expect(prepared.html).toContain('\u200a')
    expect(prepared.html).toContain('Lock：**\u200astate')
  })

  it('adds a parse sentinel after an existing strong node when needed', () => {
    const html =
      '<p data-block="0"><span data-type="strong" class="vditor-ir__node"><span class="vditor-ir__marker vditor-ir__marker--bi">**</span><strong data-newline="1">对于 ReentrantLock：</strong><span class="vditor-ir__marker vditor-ir__marker--bi">**</span></span>state 表示锁</p>'
    const prepared = addBoldParseSentinels(html)
    expect(prepared.changed).toBe(true)
    expect(prepared.html).toMatch(/<\/span>\u200astate/u)
  })

  it('adds a caret sentinel after a strong node before wbr', () => {
    const strong =
      '<span data-type="strong" class="vditor-ir__node">' +
      '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
      '<strong data-newline="1">bold</strong>' +
      '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
      '</span>'
    const spin = vi.fn((html: string) => html)
    const lute: LuteMarkdownCompatTarget = { SpinVditorIRDOM: spin }
    installLuteMarkdownCompat(lute)

    const output = lute.SpinVditorIRDOM?.(
      `<p data-block="0">before${strong}<wbr></p>`,
    )
    expect(output).toContain('</span>\u200b<wbr>')
  })

  it('adds a caret sentinel before a strong node after wbr', () => {
    const strong =
      '<span data-type="strong" class="vditor-ir__node">' +
      '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
      '<strong data-newline="1">bold</strong>' +
      '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
      '</span>'
    const spin = vi.fn((html: string) => html)
    const lute: LuteMarkdownCompatTarget = { SpinVditorIRDOM: spin }
    installLuteMarkdownCompat(lute)

    const output = lute.SpinVditorIRDOM?.(
      `<p data-block="0"><wbr>${strong}after</p>`,
    )
    expect(output).toContain('<wbr>\u200b<span data-type="strong"')
  })

  it('adds caret sentinels around inline code nodes next to wbr', () => {
    const code =
      '<span data-type="code" class="vditor-ir__node">' +
      '<span class="vditor-ir__marker">`</span>' +
      '<code data-newline="1">x</code>' +
      '<span class="vditor-ir__marker">`</span>' +
      '</span>'
    const spin = vi.fn((html: string) => html)
    const lute: LuteMarkdownCompatTarget = { SpinVditorIRDOM: spin }
    installLuteMarkdownCompat(lute)

    const after = lute.SpinVditorIRDOM?.(
      `<p data-block="0">before${code}<wbr></p>`,
    )
    expect(after).toContain('</span>\u200b<wbr>')

    const before = lute.SpinVditorIRDOM?.(
      `<p data-block="0"><wbr>${code}after</p>`,
    )
    expect(before).toContain('<wbr>\u200b<span data-type="code"')
  })

  it('wraps md2 and spin methods and strips temporary sentinels', () => {
    const received: string[] = []
    const md2 = vi.fn((markdown: string) => `<p>${markdown}</p>`)
    const spin = vi.fn((html: string) => {
      received.push(html)
      return html
    })
    const lute: LuteMarkdownCompatTarget = {
      Md2VditorIRDOM: md2,
      SpinVditorIRDOM: spin,
    }
    installLuteMarkdownCompat(lute)

    const mdOutput = lute.Md2VditorIRDOM?.(
      '**对于 ReentrantLock：**state 表示锁',
    )
    expect(mdOutput).toContain('data-type="strong"')
    expect(mdOutput).not.toContain('**对于')

    const spinOutput = lute.SpinVditorIRDOM?.(
      '<p data-block="0">**对于 ReentrantLock：**state<wbr></p>',
    )
    expect(received[0]).toContain('\u200a')
    expect(spinOutput).not.toContain('\u200a')
    expect(spinOutput).toContain('data-type="strong"')
    expect(md2).toHaveBeenCalledTimes(1)
    expect(spin).toHaveBeenCalledTimes(1)
  })
})
