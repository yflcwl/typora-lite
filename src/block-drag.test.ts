// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  countBlocksBeforeY,
  moveBlock,
  setupBlockDragging,
  topLevelBlocks,
} from './block-drag'

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect
}

function setRect(element: Element, value: DOMRect): void {
  Object.defineProperty(element, 'getBoundingClientRect', {
    value: () => value,
    configurable: true,
  })
}

function pointer(type: string, clientX: number, clientY: number): MouseEvent {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX,
    clientY,
  })
}

describe('block drag', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('counts blocks whose midpoint is above the pointer and moves a block', () => {
    document.body.innerHTML =
      '<div id="reset"><p id="a">A</p><p id="b">B</p><p id="c">C</p></div>'
    const reset = document.getElementById('reset') as HTMLElement
    const a = document.getElementById('a') as HTMLElement
    const b = document.getElementById('b') as HTMLElement
    const c = document.getElementById('c') as HTMLElement
    setRect(a, rect(0, 10, 200, 30))
    setRect(b, rect(0, 60, 200, 30))
    setRect(c, rect(0, 110, 200, 30))

    expect(topLevelBlocks(reset)).toEqual([a, b, c])
    expect(countBlocksBeforeY([a, b, c], 0)).toBe(0)
    expect(countBlocksBeforeY([a, b, c], 74)).toBe(1)
    expect(countBlocksBeforeY([a, b, c], 200)).toBe(3)

    expect(moveBlock(reset, a, [b, c], 2)).toBe(true)
    expect(Array.from(reset.children)).toEqual([b, c, a])
  })

  it('shows the handle on hover and reorders a block after pointer drag', () => {
    document.body.innerHTML =
      '<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">' +
      '<h2 id="a">A</h2><p id="b">B</p><p id="c">C</p>' +
      '</pre></div></div>'
    const container = document.getElementById('editor') as HTMLElement
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    const a = document.getElementById('a') as HTMLElement
    const b = document.getElementById('b') as HTMLElement
    const c = document.getElementById('c') as HTMLElement
    setRect(container, rect(0, 0, 800, 600))
    setRect(reset, rect(0, 0, 800, 600))
    setRect(a, rect(60, 20, 600, 30))
    setRect(b, rect(60, 70, 600, 30))
    setRect(c, rect(60, 120, 600, 30))
    const onChange = vi.fn()
    const cleanup = setupBlockDragging(container, {
      isSourceMode: () => false,
      onChange,
    })

    try {
      reset.dispatchEvent(pointer('pointermove', 100, 30))
      const handle = container.querySelector<HTMLButtonElement>('.block-drag-handle')!
      expect(handle.hidden).toBe(false)

      handle.dispatchEvent(pointer('pointerdown', 32, 30))
      window.dispatchEvent(pointer('pointermove', 100, 160))
      const indicator = container.querySelector<HTMLElement>('.block-drop-indicator')!
      expect(indicator.hidden).toBe(false)

      window.dispatchEvent(pointer('pointerup', 100, 160))
      expect(Array.from(reset.children)).toEqual([b, c, a])
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(indicator.hidden).toBe(true)
      expect(handle.hidden).toBe(false)
    } finally {
      cleanup()
    }

    expect(container.querySelector('.block-drag-handle')).toBeNull()
    expect(container.querySelector('.block-drop-indicator')).toBeNull()
  })

  it('reserves a left gutter for the handle in narrow layouts', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
    const narrowStart = css.indexOf('@media (max-width: 480px)')
    expect(narrowStart).toBeGreaterThan(-1)
    const narrow = css.slice(narrowStart)
    const rule = narrow.match(/#editor \.vditor-ir \.vditor-reset \{([^}]*)\}/)
    const padding = rule?.[1].match(/padding:\s*([^;]+)/)?.[1].trim()
    expect(padding).toBeTruthy()
    const values = padding!.replace('!important', '').trim().split(/\s+/)
    const left = parseFloat(values[3] ?? values[1] ?? values[0])
    // Handle clamps at left 4px and is 22px wide; keep a gap before block text.
    expect(left).toBeGreaterThanOrEqual(28)
  })

  it('cancels a drag without reordering on pointer cancel', () => {
    document.body.innerHTML =
      '<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">' +
      '<p id="a">A</p><p id="b">B</p>' +
      '</pre></div></div>'
    const container = document.getElementById('editor') as HTMLElement
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    const a = document.getElementById('a') as HTMLElement
    const b = document.getElementById('b') as HTMLElement
    setRect(container, rect(0, 0, 800, 600))
    setRect(reset, rect(0, 0, 800, 600))
    setRect(a, rect(60, 20, 600, 30))
    setRect(b, rect(60, 70, 600, 30))
    const onChange = vi.fn()
    const cleanup = setupBlockDragging(container, {
      isSourceMode: () => false,
      onChange,
    })

    try {
      reset.dispatchEvent(pointer('pointermove', 100, 30))
      const handle = container.querySelector<HTMLButtonElement>('.block-drag-handle')!
      handle.dispatchEvent(pointer('pointerdown', 32, 30))
      window.dispatchEvent(pointer('pointermove', 100, 120))
      window.dispatchEvent(pointer('pointercancel', 100, 120))
      expect(Array.from(reset.children)).toEqual([a, b])
      expect(onChange).not.toHaveBeenCalled()
    } finally {
      cleanup()
    }
  })
})
