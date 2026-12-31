import type { EditorSelectionSnapshot } from './images'
import {
  captureHeadingBlockSnapshot,
  restoreHeadingSelection,
} from './ir-heading-command'
import {
  captureEmptyParagraphTarget,
  cleanupEmptyParagraphTarget,
} from './ir-paste'
import { installLuteMarkdownCompat } from './lute-markdown-compat'

export type EditorTheme = 'light' | 'dark'

export interface EditorCallbacks {
  onInput(value: string): void
  onUploadImages?(files: File[]): Promise<void>
}

export interface EditorHandle {
  ready: Promise<void>
  getValue(): string
  setValue(markdown: string): void
  setTheme(theme: EditorTheme): void
  focus(): void
  destroy(): void
  getSelectionText(): string
  deleteSelection(): void
  insertText(text: string): void
  selectAll(): void
  clickToolbar(name: string): boolean
  setHeading(level: 0 | 1 | 2 | 3 | 4 | 5 | 6): boolean
  insertMathBlock(): void
  setSourceMode(enabled: boolean): void
  isSourceMode(): boolean
  setTypewriterMode(enabled: boolean): void
  captureSelection(): EditorSelectionSnapshot
  insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void
  emitChange(): void
}

function isDark(theme: EditorTheme): boolean {
  return theme === 'dark'
}

function codeBlockContentAtSelection(
  reset: HTMLElement,
  selection: Selection,
): HTMLElement | null {
  if (selection.rangeCount === 0) {
    return null
  }
  const node = selection.getRangeAt(0).startContainer
  const element = node instanceof Element ? node : node.parentElement
  const block = element?.closest<HTMLElement>(
    '.vditor-ir__node[data-type="code-block"]',
  )
  if (!block || !reset.contains(block)) {
    return null
  }
  return block.querySelector<HTMLElement>(
    'pre.vditor-ir__marker--pre > code',
  )
}

export function createEditor(
  container: HTMLElement,
  theme: EditorTheme,
  callbacks: EditorCallbacks,
): EditorHandle {
  let readyFlag = false
  let pendingValue: string | null = null
  let resolveReady!: () => void
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve
  })

  const vditor = new window.Vditor(container, {
    cdn: '/vditor',
    mode: 'ir',
    theme: isDark(theme) ? 'dark' : 'classic',
    icon: 'ant',
    lang: 'zh_CN',
    height: '100%',
    width: '100%',
    value: '',
    placeholder: '',
    tab: '    ',
    undoDelay: 200,
    cache: { enable: false },
    counter: { enable: false },
    outline: { enable: false, position: 'left' },
    typewriterMode: false,
    upload: {
      accept: 'image/*',
      multiple: true,
      handler: async (files: File[]) => {
        await callbacks.onUploadImages?.(files)
        return null
      },
    },
    toolbarConfig: { hide: true, pin: false },
    toolbar: [
      'headings',
      'bold',
      'italic',
      'strike',
      '|',
      'quote',
      'list',
      'ordered-list',
      'check',
      '|',
      'code',
      'inline-code',
      'link',
      'table',
      '|',
      'undo',
      'redo',
      '|',
      'edit-mode',
    ],
    preview: {
      theme: { current: isDark(theme) ? 'dark' : 'light' },
      hljs: {
        style: isDark(theme) ? 'github-dark' : 'github',
        // Language suggestions are rendered by our own dropdown.
        langs: [],
      },
    },
    input: (value: string) => callbacks.onInput(value),
    after: () => {
      vditor.vditor?.lute?.SetYamlFrontMatter?.(false)
      installLuteMarkdownCompat(vditor.vditor?.lute)
      readyFlag = true
      if (pendingValue !== null) {
        const value = pendingValue
        pendingValue = null
        vditor.setValue(value, true)
      }
      resolveReady()
    },
  })

  function clickSelector(selector: string): boolean {
    if (!readyFlag) {
      return false
    }
    const button = container.querySelector<HTMLButtonElement>(selector)
    if (!button) {
      return false
    }
    button.click()
    return true
  }

  return {
    ready,

    getValue: () => (readyFlag ? vditor.getValue() : (pendingValue ?? '')),

    emitChange: () => {
      if (readyFlag) {
        callbacks.onInput(vditor.getValue())
      }
    },

    setValue: (markdown: string) => {
      if (!readyFlag) {
        pendingValue = markdown
        return
      }
      vditor.setValue(markdown, true)
    },

    setTheme: (nextTheme: EditorTheme) => {
      if (!readyFlag) {
        return
      }
      vditor.setTheme(
        isDark(nextTheme) ? 'dark' : 'classic',
        isDark(nextTheme) ? 'dark' : 'light',
        isDark(nextTheme) ? 'github-dark' : 'github',
      )
    },

    focus: () => {
      if (readyFlag) {
        vditor.focus()
      }
    },

    destroy: () => vditor.destroy(),

    getSelectionText: () => (readyFlag ? vditor.getSelection() : ''),

    deleteSelection: () => {
      if (readyFlag) {
        vditor.deleteValue()
      }
    },

    insertText: (text: string) => {
      if (!readyFlag) {
        return
      }
      vditor.focus()
      if (vditor.getCurrentMode() === 'sv') {
        vditor.insertValue(text, true)
        return
      }
      document.execCommand('insertText', false, text)
    },

    selectAll: () => {
      if (!readyFlag) {
        return
      }
      if (vditor.getCurrentMode() === 'sv') {
        const source = container.querySelector<HTMLTextAreaElement>('.vditor-sv')
        if (source) {
          source.focus()
          source.select()
        }
        return
      }
      const content = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
      if (!content) {
        return
      }
      const selection = window.getSelection()
      if (!selection) {
        return
      }
      const codeContent = codeBlockContentAtSelection(content, selection)
      vditor.focus()
      const range = document.createRange()
      range.selectNodeContents(codeContent ?? content)
      selection.removeAllRanges()
      selection.addRange(range)
    },

    clickToolbar: (name: string) =>
      clickSelector(`.vditor-toolbar button[data-type="${name}"]`),

    setHeading: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => {
      if (!readyFlag) {
        return false
      }
      if (level === 0) {
        const headings = container.querySelector<HTMLButtonElement>(
          '.vditor-toolbar button[data-type="headings"]',
        )
        if (!headings) {
          return false
        }
        if (headings.classList.contains('vditor-menu--current')) {
          headings.click()
        }
        return true
      }
      if (vditor.getCurrentMode() === 'ir') {
        const reset = container.querySelector<HTMLElement>(
          '.vditor-ir .vditor-reset',
        )
        const snapshot = reset ? captureHeadingBlockSnapshot(reset) : null
        const clicked = clickSelector(
          `.vditor-toolbar button[data-tag="h${level}"]`,
        )
        if (clicked && reset && snapshot) {
          restoreHeadingSelection(reset, snapshot)
        }
        return clicked
      }
      return clickSelector(`.vditor-toolbar button[data-tag="h${level}"]`)
    },

    insertMathBlock: () => {
      if (!readyFlag) {
        return
      }
      vditor.focus()
      vditor.insertMD('\n$$\n\n$$\n')
    },

    setSourceMode: (enabled: boolean) => {
      if (!readyFlag) {
        return
      }
      const current = vditor.getCurrentMode()
      if ((current === 'sv') !== enabled) {
        const target = enabled ? 'sv' : 'ir'
        clickSelector(`.vditor-toolbar button[data-mode="${target}"]`)
      }
      document.documentElement.classList.toggle('source-mode', enabled)
    },

    isSourceMode: () => readyFlag && vditor.getCurrentMode() === 'sv',

    setTypewriterMode: (enabled: boolean) => {
      if (!readyFlag) {
        return
      }
      const internal = vditor.vditor
      if (internal) {
        internal.options.typewriterMode = enabled
      }
      window.dispatchEvent(new Event('resize'))
      if (enabled) {
        vditor.focus()
      }
    },

    captureSelection: (): EditorSelectionSnapshot => {
      if (!readyFlag) {
        return { mode: 'ir', range: null, start: 0, end: 0 }
      }
      if (vditor.getCurrentMode() === 'sv') {
        const source = container.querySelector<HTMLTextAreaElement>('.vditor-sv')
        return {
          mode: 'sv',
          range: null,
          start: source ? source.selectionStart : 0,
          end: source ? source.selectionEnd : 0,
        }
      }
      const selection = window.getSelection()
      const range =
        selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
      return { mode: 'ir', range, start: 0, end: 0 }
    },

    insertMarkdownAt: (markdown: string, snapshot: EditorSelectionSnapshot) => {
      if (!readyFlag) {
        return
      }
      if (snapshot.mode === 'sv') {
        const source = container.querySelector<HTMLTextAreaElement>('.vditor-sv')
        if (source) {
          source.focus({ preventScroll: true })
          source.setSelectionRange(snapshot.start, snapshot.end)
        } else {
          vditor.focus()
        }
        vditor.insertMD(markdown)
        return
      }
      const reset = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
      const emptyParagraph =
        reset && snapshot.range
          ? captureEmptyParagraphTarget(reset, snapshot.range)
          : null
      if (reset) {
        reset.focus({ preventScroll: true })
      } else {
        vditor.focus()
      }
      if (
        reset &&
        snapshot.range &&
        reset.contains(snapshot.range.commonAncestorContainer)
      ) {
        const selection = window.getSelection()
        if (selection) {
          selection.removeAllRanges()
          selection.addRange(snapshot.range)
        }
      }
      vditor.insertMD(markdown)
      if (emptyParagraph) {
        window.setTimeout(
          () => cleanupEmptyParagraphTarget(emptyParagraph),
          0,
        )
      }
    },
  }
}
