// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEditor, type EditorCallbacks } from './editor'

class FakeVditor {
  static last: FakeVditor | null = null
  options: Record<string, any>
  lute = { SetYamlFrontMatter: vi.fn() }
  vditor = { options: {}, lute: this.lute }
  mode: 'ir' | 'sv' = 'ir'
  focused = false
  inserted: string[] = []
  insertedValues: string[] = []

  constructor(container: HTMLElement, options: Record<string, any>) {
    this.options = options
    FakeVditor.last = this
    container.innerHTML =
      '<div class="vditor-ir"><pre class="vditor-reset" contenteditable="true"></pre></div>' +
      '<textarea class="vditor-sv"></textarea>'
    Promise.resolve().then(() => options.after?.())
  }

  getCurrentMode(): 'ir' | 'sv' {
    return this.mode
  }

  getValue(): string {
    return ''
  }

  setValue(): void {}

  setTheme(): void {}

  focus(): void {
    this.focused = true
  }

  destroy(): void {}

  getSelection(): string {
    return ''
  }

  deleteValue(): void {}

  insertValue(value: string): void {
    this.insertedValues.push(value)
  }

  insertMD(markdown: string): void {
    this.inserted.push(markdown)
  }
}

function mountEditor(callbacks: EditorCallbacks = { onInput: vi.fn() }) {
  document.body.innerHTML = '<div id="editor"></div>'
  const container = document.getElementById('editor') as HTMLElement
  ;(window as unknown as { Vditor: unknown }).Vditor = FakeVditor
  const handle = createEditor(container, 'light', callbacks)
  return { container, handle }
}

describe('editor image helpers', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
    FakeVditor.last = null
  })

  it('captures_and_restores_ir_selection_and_inserts_markdown', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    reset.textContent = 'hello'
    const text = reset.firstChild as Text
    const range = document.createRange()
    range.setStart(text, 2)
    range.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)

    const snapshot = handle.captureSelection()
    expect(snapshot.mode).toBe('ir')
    expect(snapshot.range?.startContainer).toBe(text)
    expect(snapshot.range?.startOffset).toBe(2)

    const moved = document.createRange()
    moved.setStart(text, 0)
    moved.collapse(true)
    selection.removeAllRanges()
    selection.addRange(moved)

    const focusSpy = vi.spyOn(reset, 'focus')
    handle.insertMarkdownAt('![x](./a.png)', snapshot)
    const fake = FakeVditor.last as FakeVditor
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(fake.inserted).toEqual(['![x](./a.png)'])
    expect(selection.anchorNode).toBe(text)
    expect(selection.anchorOffset).toBe(2)
  })

  it('removes a blank paragraph after inserting block markdown such as a table', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    reset.innerHTML =
      '<h2 data-block="0">判断显著性</h2>' +
      '<p data-block="0" id="blank"></p>' +
      '<p data-block="0">引导 Claude 撰写记忆</p>'
    const blank = reset.querySelector('#blank') as HTMLElement
    const caret = document.createRange()
    caret.setStart(blank, 0)
    caret.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(caret)

    const snapshot = handle.captureSelection()
    const fake = FakeVditor.last as FakeVditor
    fake.insertMD = (markdown: string) => {
      fake.inserted.push(markdown)
      blank.insertAdjacentHTML(
        'afterend',
        '<table data-block="0" data-type="table"><tbody><tr><td>A</td></tr></tbody></table>',
      )
    }

    handle.insertMarkdownAt(
      '| A |\n| --- |\n| 1 |',
      snapshot,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(reset.querySelector('#blank')).toBeNull()
    expect(reset.children.length).toBe(3)
    expect(reset.children[1].tagName).toBe('TABLE')
    expect(fake.inserted).toEqual(['| A |\n| --- |\n| 1 |'])
  })

  it('keeps a blank paragraph when inserted markdown fills it inline', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    reset.innerHTML = '<p data-block="0" id="blank"></p>'
    const blank = reset.querySelector('#blank') as HTMLElement
    const caret = document.createRange()
    caret.setStart(blank, 0)
    caret.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(caret)

    const snapshot = handle.captureSelection()
    const fake = FakeVditor.last as FakeVditor
    fake.insertMD = (markdown: string) => {
      fake.inserted.push(markdown)
      blank.innerHTML = '<img src="a.png">'
    }

    handle.insertMarkdownAt('![x](a.png)', snapshot)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(reset.querySelector('#blank')).not.toBeNull()
    expect(reset.querySelector('#blank img')).not.toBeNull()
  })

  it('captures_and_inserts_markdown_in_source_mode', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const fake = FakeVditor.last as FakeVditor
    fake.mode = 'sv'
    const source = container.querySelector('.vditor-sv') as HTMLTextAreaElement
    source.value = 'abcdef'
    source.setSelectionRange(1, 3)
    const snapshot = handle.captureSelection()
    expect(snapshot).toEqual({ mode: 'sv', range: null, start: 1, end: 3 })

    source.setSelectionRange(5, 5)
    const focusSpy = vi.spyOn(source, 'focus')
    handle.insertMarkdownAt('xx', snapshot)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(source.selectionStart).toBe(1)
    expect(source.selectionEnd).toBe(3)
    expect(fake.inserted).toEqual(['xx'])
  })

  it('configures_vditor_tab_indentation', async () => {
    const { handle } = mountEditor()
    await handle.ready
    const fake = FakeVditor.last as FakeVditor
    expect(fake.options.tab).toBe('    ')
  })

  it('disables_yaml_front_matter_for_leading_horizontal_rules', async () => {
    const { handle } = mountEditor()
    await handle.ready
    const fake = FakeVditor.last as FakeVditor
    expect(fake.lute.SetYamlFrontMatter).toHaveBeenCalledWith(false)
  })

  it('configures_vditor_upload_handler_to_delegate_image_files', async () => {
    const onUploadImages = vi.fn().mockResolvedValue(undefined)
    const { handle } = mountEditor({ onInput: vi.fn(), onUploadImages })
    await handle.ready
    const fake = FakeVditor.last as FakeVditor
    const files = [new File(['x'], 'a.png', { type: 'image/png' })]
    const result = await fake.options.upload.handler(files)
    expect(onUploadImages).toHaveBeenCalledWith(files)
    expect(result).toBeNull()
  })

  it('inserts text through the active editor mode without a fallback write', async () => {
    const execCommand = vi.fn(() => false)
    Object.defineProperty(document, 'execCommand', {
      value: execCommand,
      configurable: true,
    })
    const { handle } = mountEditor()
    await handle.ready
    const fake = FakeVditor.last as FakeVditor

    handle.insertText('source text')
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'source text')
    expect(fake.insertedValues).toEqual([])

    execCommand.mockClear()
    fake.mode = 'sv'
    handle.insertText('source mode')
    expect(execCommand).not.toHaveBeenCalled()
    expect(fake.insertedValues).toEqual(['source mode'])
  })

  it('selects_only_code_block_content_when_selection_is_inside_it', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    reset.innerHTML =
      '<p>before</p>' +
      '<div class="vditor-ir__node" data-type="code-block">' +
      '<span class="vditor-ir__marker--info">java</span>' +
      '<pre class="vditor-ir__marker--pre"><code>int a = 1;\nint b = 2;\n</code></pre>' +
      '</div>' +
      '<p>after</p>'
    const code = reset.querySelector('code') as HTMLElement
    const text = code.firstChild as Text
    const caret = document.createRange()
    caret.setStart(text, 3)
    caret.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(caret)

    handle.selectAll()

    expect(selection.rangeCount).toBe(1)
    expect(selection.toString()).toBe('int a = 1;\nint b = 2;\n')
    const range = selection.getRangeAt(0)
    expect(range.startContainer).toBe(code)
    expect(range.startOffset).toBe(0)
    expect(range.endContainer).toBe(code)
    expect(range.endOffset).toBe(1)
  })

  it('selects_whole_document_when_selection_is_outside_code_blocks', async () => {
    const { container, handle } = mountEditor()
    await handle.ready
    const reset = container.querySelector('.vditor-reset') as HTMLElement
    reset.innerHTML =
      '<p id="before">before</p>' +
      '<div class="vditor-ir__node" data-type="code-block">' +
      '<pre class="vditor-ir__marker--pre"><code>int a = 1;</code></pre>' +
      '</div>'
    const before = reset.querySelector('#before') as HTMLElement
    const caret = document.createRange()
    caret.setStart(before.firstChild as Text, 1)
    caret.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(caret)

    handle.selectAll()

    const range = selection.getRangeAt(0)
    expect(range.startContainer).toBe(reset)
    expect(range.startOffset).toBe(0)
    expect(range.endContainer).toBe(reset)
    expect(range.endOffset).toBe(reset.childNodes.length)
  })

  it('returns_empty_snapshot_before_ready', () => {
    document.body.innerHTML = '<div id="editor"></div>'
    const container = document.getElementById('editor') as HTMLElement
    ;(window as unknown as { Vditor: unknown }).Vditor = class {
      constructor() {}
    }
    const handle = createEditor(container, 'light', { onInput: vi.fn() })
    expect(handle.captureSelection()).toEqual({ mode: 'ir', range: null, start: 0, end: 0 })
    handle.insertMarkdownAt('x', { mode: 'ir', range: null, start: 0, end: 0 })
  })
})
