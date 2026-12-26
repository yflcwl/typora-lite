import type { MenuCommand } from './menu'

export interface KeyInput {
  key: string
  code?: string
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey?: boolean
}

export interface ShortcutBindingOptions {
  isModalOpen(): boolean
  onCommand(command: MenuCommand): void
}

export function bindShortcutHandler(
  target: Window,
  options: ShortcutBindingOptions,
): () => void {
  const listener = (event: KeyboardEvent): void => {
    if (options.isModalOpen()) {
      return
    }
    const command = shortcutToCommand(event)
    if (!command) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    options.onCommand(command)
  }
  target.addEventListener('keydown', listener, true)
  return () => target.removeEventListener('keydown', listener, true)
}

export function shortcutToCommand(event: KeyInput): MenuCommand | null {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  const code = event.code
  const digit = code && /^Digit[0-9]$/.test(code)
    ? code.slice(5)
    : /^[0-9]$/.test(event.key)
      ? event.key
      : ''

  const matches = (ctrl: boolean, shift: boolean, alt: boolean): boolean =>
    event.ctrlKey === ctrl &&
    event.shiftKey === shift &&
    event.altKey === alt &&
    !event.metaKey

  if (matches(true, true, false)) {
    if (digit === '1') return 'view.outline'
    if (digit === '3') return 'view.files'
    if (
      code === 'Equal' ||
      code === 'NumpadAdd' ||
      key === '+' ||
      key === '='
    ) {
      return 'view.zoom-in'
    }
    if (
      code === 'Minus' ||
      code === 'NumpadSubtract' ||
      key === '-' ||
      key === '_'
    ) {
      return 'view.zoom-out'
    }
    if (code === 'BracketLeft' || key === '[' || key === '{') return 'paragraph.ordered-list'
    if (code === 'BracketRight' || key === ']' || key === '}') return 'paragraph.unordered-list'
    if (code === 'Backquote' || key === '`' || key === '~') return 'format.inline-code'
    switch (key) {
      case 'o':
        return 'file.open-folder'
      case 's':
        return 'file.save-as'
      case 'q':
        return 'paragraph.quote'
      case 'x':
        return 'paragraph.task-list'
      case 'k':
        return 'paragraph.code-block'
      case 'm':
        return 'paragraph.math-block'
      case 'i':
        return 'format.image'
      case 'l':
        return 'view.toggle-sidebar'
      default:
        return null
    }
  }

  if (matches(true, false, false)) {
    if (digit === '0') return 'paragraph.p'
    if (digit >= '1' && digit <= '6') {
      return `paragraph.h${digit}` as MenuCommand
    }
    switch (key) {
      case 'n':
        return 'file.new'
      case 'o':
        return 'file.open'
      case 's':
        return 'file.save'
      case 't':
        return 'paragraph.table'
      case 'b':
        return 'format.bold'
      case 'i':
        return 'format.italic'
      case 'k':
        return 'format.link'
      case 'z':
        return 'edit.undo'
      case 'y':
        return 'edit.redo'
      case 'a':
        return 'edit.select-all'
      case '/':
        return 'view.source'
      default:
        return code === 'Slash' ? 'view.source' : null
    }
  }

  if (matches(false, true, true)) {
    if (code === 'Digit5' || event.key === '5' || event.key === '%') {
      return 'format.strike'
    }
    return null
  }

  if (matches(false, false, false)) {
    if (key === 'F8') return 'view.focus'
    if (key === 'F9') return 'view.typewriter'
    if (key === 'F11') return 'view.fullscreen'
    return null
  }

  return null
}
