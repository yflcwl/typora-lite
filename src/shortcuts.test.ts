// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  bindShortcutHandler,
  shortcutToCommand,
  type KeyInput,
} from './shortcuts'

function key(keyValue: string, overrides: Partial<KeyInput> = {}): KeyInput {
  return {
    key: keyValue,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides,
  }
}

describe('shortcutToCommand', () => {
  it('maps_file_shortcuts', () => {
    expect(shortcutToCommand(key('n', { ctrlKey: true }))).toBe('file.new')
    expect(shortcutToCommand(key('o', { ctrlKey: true }))).toBe('file.open')
    expect(shortcutToCommand(key('O', { ctrlKey: true, shiftKey: true }))).toBe('file.open-folder')
    expect(shortcutToCommand(key('s', { ctrlKey: true }))).toBe('file.save')
    expect(shortcutToCommand(key('S', { ctrlKey: true, shiftKey: true }))).toBe('file.save-as')
  })

  it('maps_paragraph_and_format_shortcuts', () => {
    expect(shortcutToCommand(key('1', { ctrlKey: true }))).toBe('paragraph.h1')
    expect(shortcutToCommand(key('6', { ctrlKey: true }))).toBe('paragraph.h6')
    expect(shortcutToCommand(key('0', { ctrlKey: true }))).toBe('paragraph.p')
    expect(shortcutToCommand(key('Q', { ctrlKey: true, shiftKey: true }))).toBe(
      'paragraph.quote',
    )
    expect(
      shortcutToCommand(key('{', { code: 'BracketLeft', ctrlKey: true, shiftKey: true })),
    ).toBe('paragraph.ordered-list')
    expect(
      shortcutToCommand(key('}', { code: 'BracketRight', ctrlKey: true, shiftKey: true })),
    ).toBe('paragraph.unordered-list')
    expect(shortcutToCommand(key('X', { ctrlKey: true, shiftKey: true }))).toBe(
      'paragraph.task-list',
    )
    expect(shortcutToCommand(key('K', { ctrlKey: true, shiftKey: true }))).toBe(
      'paragraph.code-block',
    )
    expect(shortcutToCommand(key('M', { ctrlKey: true, shiftKey: true }))).toBe(
      'paragraph.math-block',
    )
    expect(shortcutToCommand(key('t', { ctrlKey: true }))).toBe('paragraph.table')
    expect(shortcutToCommand(key('b', { ctrlKey: true }))).toBe('format.bold')
    expect(shortcutToCommand(key('i', { ctrlKey: true }))).toBe('format.italic')
    expect(shortcutToCommand(key('I', { ctrlKey: true, shiftKey: true }))).toBe(
      'format.image',
    )
    expect(
      shortcutToCommand(key('~', { code: 'Backquote', ctrlKey: true, shiftKey: true })),
    ).toBe('format.inline-code')
    expect(shortcutToCommand(key('k', { ctrlKey: true }))).toBe('format.link')
    expect(
      shortcutToCommand(key('%', { code: 'Digit5', altKey: true, shiftKey: true })),
    ).toBe('format.strike')
  })

  it('maps_view_and_edit_shortcuts', () => {
    expect(shortcutToCommand(key('/', { ctrlKey: true }))).toBe('view.source')
    expect(shortcutToCommand(key('F8'))).toBe('view.focus')
    expect(shortcutToCommand(key('F9'))).toBe('view.typewriter')
    expect(shortcutToCommand(key('F11'))).toBe('view.fullscreen')
    expect(shortcutToCommand(key('L', { ctrlKey: true, shiftKey: true }))).toBe(
      'view.toggle-sidebar',
    )
    expect(
      shortcutToCommand(key('!', { code: 'Digit1', ctrlKey: true, shiftKey: true })),
    ).toBe('view.outline')
    expect(
      shortcutToCommand(key('#', { code: 'Digit3', ctrlKey: true, shiftKey: true })),
    ).toBe('view.files')
    expect(shortcutToCommand(key('z', { ctrlKey: true }))).toBe('edit.undo')
    expect(shortcutToCommand(key('y', { ctrlKey: true }))).toBe('edit.redo')
    expect(shortcutToCommand(key('a', { ctrlKey: true }))).toBe('edit.select-all')
  })

  it('maps_zoom_shortcuts', () => {
    expect(
      shortcutToCommand(key('+', { code: 'Equal', ctrlKey: true, shiftKey: true })),
    ).toBe('view.zoom-in')
    expect(
      shortcutToCommand(key('=', { code: 'Equal', ctrlKey: true, shiftKey: true })),
    ).toBe('view.zoom-in')
    expect(
      shortcutToCommand(
        key('+', { code: 'NumpadAdd', ctrlKey: true, shiftKey: true }),
      ),
    ).toBe('view.zoom-in')
    expect(
      shortcutToCommand(key('_', { code: 'Minus', ctrlKey: true, shiftKey: true })),
    ).toBe('view.zoom-out')
    expect(
      shortcutToCommand(key('-', { code: 'Minus', ctrlKey: true, shiftKey: true })),
    ).toBe('view.zoom-out')
    expect(
      shortcutToCommand(
        key('-', { code: 'NumpadSubtract', ctrlKey: true, shiftKey: true }),
      ),
    ).toBe('view.zoom-out')
    expect(shortcutToCommand(key('-', { code: 'Minus', ctrlKey: true }))).toBeNull()
  })

  it('rejects_clipboard_keys_and_modified_function_keys', () => {
    expect(shortcutToCommand(key('c', { ctrlKey: true }))).toBeNull()
    expect(shortcutToCommand(key('x', { ctrlKey: true }))).toBeNull()
    expect(shortcutToCommand(key('v', { ctrlKey: true }))).toBeNull()
    expect(shortcutToCommand(key('F8', { ctrlKey: true }))).toBeNull()
    expect(shortcutToCommand(key('F9', { altKey: true }))).toBeNull()
    expect(shortcutToCommand(key('F11', { shiftKey: true }))).toBeNull()
    expect(shortcutToCommand(key('q', { ctrlKey: true }))).toBeNull()
    expect(shortcutToCommand(key('s', { ctrlKey: true, metaKey: true }))).toBeNull()
    expect(shortcutToCommand(key('Enter'))).toBeNull()
  })
})

describe('bindShortcutHandler', () => {
  it('intercepts_mapped_shortcuts_before_editor_element_handler', () => {
    document.body.innerHTML = '<div id="editor" contenteditable="true">格式文字</div>'
    const editor = document.getElementById('editor') as HTMLDivElement
    const editorHandler = vi.fn()
    editor.addEventListener('keydown', editorHandler)
    const onCommand = vi.fn()
    const unbind = bindShortcutHandler(window, {
      isModalOpen: () => false,
      onCommand,
    })

    try {
      const event = new KeyboardEvent('keydown', {
        key: 'b',
        code: 'KeyB',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
      editor.dispatchEvent(event)

      expect(onCommand).toHaveBeenCalledExactlyOnceWith('format.bold')
      expect(editorHandler).not.toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(true)
    } finally {
      unbind()
    }
  })

  it('ignores_mapped_shortcuts_while_modal_open', () => {
    document.body.innerHTML = '<div id="editor" contenteditable="true">x</div>'
    const editor = document.getElementById('editor') as HTMLDivElement
    const editorHandler = vi.fn()
    editor.addEventListener('keydown', editorHandler)
    const onCommand = vi.fn()
    const unbind = bindShortcutHandler(window, {
      isModalOpen: () => true,
      onCommand,
    })

    try {
      const event = new KeyboardEvent('keydown', {
        key: 'b',
        code: 'KeyB',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
      editor.dispatchEvent(event)

      expect(onCommand).not.toHaveBeenCalled()
      expect(editorHandler).toHaveBeenCalledTimes(1)
      expect(event.defaultPrevented).toBe(false)
    } finally {
      unbind()
    }
  })

  it('does_not_intercept_unmapped_keys', () => {
    document.body.innerHTML = '<div id="editor" contenteditable="true">x</div>'
    const editor = document.getElementById('editor') as HTMLDivElement
    const editorHandler = vi.fn()
    editor.addEventListener('keydown', editorHandler)
    const onCommand = vi.fn()
    const unbind = bindShortcutHandler(window, {
      isModalOpen: () => false,
      onCommand,
    })

    try {
      const event = new KeyboardEvent('keydown', {
        key: 'c',
        code: 'KeyC',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
      editor.dispatchEvent(event)

      expect(onCommand).not.toHaveBeenCalled()
      expect(editorHandler).toHaveBeenCalledTimes(1)
      expect(event.defaultPrevented).toBe(false)
    } finally {
      unbind()
    }
  })
})
