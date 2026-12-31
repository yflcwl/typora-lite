import './styles.css'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { setupBackToTop, type BackToTopHandle } from './back-to-top'
import { confirmAction, isConfirmDialogOpen } from './confirm-action'
import { askUnsaved } from './confirm'
import { createEditor, type EditorHandle, type EditorTheme } from './editor'
import {
  ImageSupport,
  installDropGuard,
  type EditorSelectionSnapshot,
} from './images'
import { fileNameFromPath, windowTitle } from './file-state'
import { DocumentController, type DocumentState } from './files'
import { setMenuChecked, setupMenuBar, type MenuCommand } from './menu'
import { extractHeadings, renderOutline } from './outline'
import { isPathInside, isSamePath, replacePathPrefix } from './path-utils'
import { loadLastSession, saveLastSession } from './session'
import { setupCodeBlockEnhancements } from './code-blocks'
import { setupBlockDragging } from './block-drag'
import { setupIrBlockEditing } from './ir-block-editing'
import {
  isRangeInHeading,
  normalizeHeadingPasteText,
  setupIrHeadingPaste,
} from './ir-heading-paste'
import { setupIrInlineFormatting } from './ir-inline-format'
import { setupIrInlineCodeShortcut } from './ir-inline-code-shortcut'
import { setupIrListShortcut } from './ir-list-shortcut'
import { setupIrEmptyParagraphPaste } from './ir-paste'
import { setupIrRuleShortcut } from './ir-rule-shortcut'
import { setupTreeBlocks } from './tree-blocks'
import { askTableSize, isTableDialogOpen } from './table-dialog'
import { setupTableResize } from './table-resize'
import { setupTableSupport } from './table-support'
import { tsvToMarkdown } from './table-utils'
import { bindShortcutHandler } from './shortcuts'
import { countStats, formatStats } from './stats'
import {
  chooseFolder,
  createDirectory,
  deletePath,
  getStartupFile,
  imageGateway,
  listDirectory,
  movePath,
  readClipboardText,
  renamePath,
  setWebviewZoom,
  tauriGateway,
  writeClipboardText,
} from './tauri'
import { FileTree } from './tree'
import { createZoomController } from './zoom'

const THEME_KEY = 'typora-lite:theme'
const SIDEBAR_WIDTH_KEY = 'typora-lite:sidebar-width'
const DEFAULT_SIDEBAR_WIDTH = 260
const MIN_SIDEBAR_WIDTH = 180
const MAX_SIDEBAR_WIDTH = 520

function clampSidebarWidth(width: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)))
}

function loadSidebarWidth(): number {
  try {
    const raw = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    return Number.isFinite(raw) && raw > 0 ? clampSidebarWidth(raw) : DEFAULT_SIDEBAR_WIDTH
  } catch {
    return DEFAULT_SIDEBAR_WIDTH
  }
}

function persistSidebarWidth(width: number): void {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(width)))
  } catch {
    // localStorage 不可用时忽略
  }
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) {
    throw new Error(`Missing element #${id}`)
  }
  return element as T
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function loadTheme(): EditorTheme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function saveTheme(theme: EditorTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // localStorage 不可用时忽略
  }
}

const menubar = byId<HTMLElement>('menubar')
const treeEl = byId<HTMLElement>('tree')
const outlineEl = byId<HTMLElement>('outline')
const editorContainer = byId<HTMLElement>('editor')
const backToTopButton = byId<HTMLButtonElement>('back-to-top')
const folderNameEl = byId<HTMLElement>('folder-name')
const statusCount = byId<HTMLElement>('status-count')
const statusMode = byId<HTMLElement>('status-mode')
const sidebar = byId<HTMLElement>('sidebar')
const panelFiles = byId<HTMLElement>('panel-files')
const panelOutline = byId<HTMLElement>('panel-outline')
const tabFiles = byId<HTMLButtonElement>('tab-files')
const tabOutline = byId<HTMLButtonElement>('tab-outline')
const refreshButton = byId<HTMLButtonElement>('btn-refresh')
const newDirButton = byId<HTMLButtonElement>('btn-new-dir')
const statusFiles = byId<HTMLButtonElement>('status-files')
const statusOutline = byId<HTMLButtonElement>('status-outline')
const sidebarToggle = byId<HTMLButtonElement>('btn-sidebar-toggle')
const sidebarResizer = byId<HTMLElement>('sidebar-resizer')
const toastEl = byId<HTMLElement>('toast')
const unsavedModal = byId<HTMLElement>('unsaved-modal')

let sidebarWidth = loadSidebarWidth()
sidebar.style.width = `${sidebarWidth}px`

let imageSupport: ImageSupport | undefined
let backToTop: BackToTopHandle | null = null
let pickerSelection: EditorSelectionSnapshot | undefined
const imageInput = document.createElement('input')
imageInput.type = 'file'
imageInput.accept = 'image/*'
imageInput.multiple = true
imageInput.hidden = true
document.body.appendChild(imageInput)
imageInput.addEventListener('change', () => {
  const files = Array.from(imageInput.files ?? [])
  const selection = pickerSelection
  pickerSelection = undefined
  imageInput.value = ''
  void imageSupport?.importFiles(files, selection)
})

let toastTimer: number | null = null
function showToast(
  message: string,
  isError = false,
  ms?: number,
  success = false,
): void {
  toastEl.textContent = message
  toastEl.classList.toggle('toast--error', isError)
  toastEl.classList.toggle('toast--success', success)
  toastEl.hidden = false
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer)
  }
  toastTimer = window.setTimeout(
    () => {
      toastEl.hidden = true
      toastTimer = null
    },
    ms ?? (isError ? 4000 : 3000),
  )
}

let outlineTimer: number | null = null
let currentFolder: string | null = null
let typewriterOn = false
let lastMarkdown = ''
let lastWindowTitle = ''
let lastActivePath: string | null | undefined = undefined

function refreshStats(markdown = lastMarkdown): void {
  statusCount.textContent = formatStats(countStats(markdown))
}

function refreshOutline(markdown = lastMarkdown): void {
  const headings = extractHeadings(markdown)
  renderOutline(outlineEl, headings, (heading) => {
    const elements = editorContainer.querySelectorAll<HTMLElement>(
      '.vditor-ir .vditor-reset h1, .vditor-ir .vditor-reset h2, .vditor-ir .vditor-reset h3, ' +
        '.vditor-ir .vditor-reset h4, .vditor-ir .vditor-reset h5, .vditor-ir .vditor-reset h6',
    )
    elements[heading.index]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function scheduleOutline(): void {
  if (outlineTimer !== null) {
    window.clearTimeout(outlineTimer)
  }
  outlineTimer = window.setTimeout(() => {
    outlineTimer = null
    refreshOutline(lastMarkdown)
  }, 200)
}

function updateSidebarState(): void {
  const visible = !sidebar.classList.contains('collapsed')
  const filesActive = visible && !panelFiles.hidden
  const outlineActive = visible && !panelOutline.hidden
  statusFiles.classList.toggle('active', filesActive)
  statusOutline.classList.toggle('active', outlineActive)
  statusFiles.setAttribute('aria-pressed', String(filesActive))
  statusOutline.setAttribute('aria-pressed', String(outlineActive))
  sidebarToggle.setAttribute('aria-expanded', String(visible))
  sidebarToggle.classList.toggle('active', visible)
}

function syncMenuChecks(): void {
  setMenuChecked(menubar, 'theme.light', document.documentElement.dataset.theme === 'light')
  setMenuChecked(menubar, 'theme.dark', document.documentElement.dataset.theme === 'dark')
  setMenuChecked(menubar, 'view.toggle-sidebar', !sidebar.classList.contains('collapsed'))
  setMenuChecked(menubar, 'view.source', editor.isSourceMode())
  setMenuChecked(menubar, 'view.focus', document.documentElement.classList.contains('focus-mode'))
  setMenuChecked(menubar, 'view.typewriter', typewriterOn)
  setMenuChecked(menubar, 'view.fullscreen', Boolean(document.fullscreenElement))
  updateSidebarState()
}

function showSidebarTab(tab: 'files' | 'outline'): void {
  const showFiles = tab === 'files'
  panelFiles.hidden = !showFiles
  panelOutline.hidden = showFiles
  tabFiles.classList.toggle('active', showFiles)
  tabOutline.classList.toggle('active', !showFiles)
  sidebar.classList.remove('collapsed')
  syncMenuChecks()
}

function toggleSidebar(): void {
  sidebar.classList.toggle('collapsed')
  syncMenuChecks()
}

function toggleSidebarTab(tab: 'files' | 'outline'): void {
  const visible = !sidebar.classList.contains('collapsed')
  const selected = tab === 'files' ? !panelFiles.hidden : !panelOutline.hidden
  if (visible && selected) {
    sidebar.classList.add('collapsed')
    syncMenuChecks()
    return
  }
  showSidebarTab(tab)
}

function setupSidebarResize(): void {
  let dragging = false
  let startX = 0
  let startWidth = sidebarWidth

  const onMove = (event: PointerEvent): void => {
    if (!dragging) {
      return
    }
    event.preventDefault()
    sidebarWidth = clampSidebarWidth(startWidth + event.clientX - startX)
    sidebar.style.width = `${sidebarWidth}px`
  }

  const finishDrag = (): void => {
    if (!dragging) {
      return
    }
    dragging = false
    document.body.classList.remove('resizing-sidebar')
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', finishDrag)
    window.removeEventListener('pointercancel', finishDrag)
    persistSidebarWidth(sidebarWidth)
  }

  sidebarResizer.addEventListener('pointerdown', (event) => {
    if (sidebar.classList.contains('collapsed') || event.button !== 0) {
      return
    }
    dragging = true
    startX = event.clientX
    startWidth = sidebarWidth
    document.body.classList.add('resizing-sidebar')
    event.preventDefault()
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
  })
}

function clickEditorToolbar(name: string): void {
  if (!editor.clickToolbar(name)) {
    showToast('当前操作不可用', true)
  }
}

function setEditorHeading(level: 0 | 1 | 2 | 3 | 4 | 5 | 6): void {
  if (!editor.setHeading(level)) {
    showToast('当前操作不可用', true)
  }
}

function toggleSourceMode(): void {
  const next = !editor.isSourceMode()
  editor.setSourceMode(next)
  statusMode.textContent = editor.isSourceMode() ? '源代码模式' : '即时渲染'
  lastMarkdown = editor.getValue()
  refreshStats(lastMarkdown)
  refreshOutline(lastMarkdown)
  syncMenuChecks()
  backToTop?.update()
}

function markFocusBlock(): void {
  const content = editorContainer.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
  if (!content) {
    return
  }
  content.querySelectorAll('.focus-current').forEach((element) => {
    element.classList.remove('focus-current')
  })
  const selection = window.getSelection()
  if (!selection || !selection.anchorNode) {
    return
  }
  let node: Node | null = selection.anchorNode
  while (node && node.parentElement !== content) {
    node = node.parentElement
  }
  if (node instanceof HTMLElement) {
    node.classList.add('focus-current')
  }
}

function onFocusSelectionChange(): void {
  if (document.documentElement.classList.contains('focus-mode')) {
    markFocusBlock()
  }
}

function toggleFocusMode(): void {
  const enabled = !document.documentElement.classList.contains('focus-mode')
  document.documentElement.classList.toggle('focus-mode', enabled)
  if (enabled) {
    markFocusBlock()
    document.addEventListener('selectionchange', onFocusSelectionChange)
  } else {
    document.removeEventListener('selectionchange', onFocusSelectionChange)
    editorContainer.querySelectorAll('.focus-current').forEach((element) => {
      element.classList.remove('focus-current')
    })
  }
  syncMenuChecks()
}

let typewriterFrame = 0

function centerTypewriter(): void {
  if (!typewriterOn || editor.isSourceMode()) {
    return
  }
  const scroller = editorContainer
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }
  const range = selection.getRangeAt(0)
  if (!scroller.contains(range.startContainer)) {
    return
  }
  let rect = range.getBoundingClientRect()
  if (rect.height === 0 && rect.top === 0) {
    const node = range.startContainer
    const element = node instanceof Element ? node : node.parentElement
    if (element) {
      rect = element.getBoundingClientRect()
    }
  }
  const containerRect = scroller.getBoundingClientRect()
  const delta = rect.top + rect.height / 2 - (containerRect.top + containerRect.height / 2)
  if (Math.abs(delta) > 1) {
    scroller.scrollTop += delta
  }
}

function scheduleTypewriterCenter(): void {
  if (!typewriterOn || editor.isSourceMode() || typewriterFrame !== 0) {
    return
  }
  typewriterFrame = window.requestAnimationFrame(() => {
    typewriterFrame = 0
    centerTypewriter()
  })
}

function toggleTypewriterMode(): void {
  typewriterOn = !typewriterOn
  editor.setTypewriterMode(typewriterOn)
  syncMenuChecks()
  if (typewriterOn) {
    window.requestAnimationFrame(() => centerTypewriter())
  }
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else {
      await document.documentElement.requestFullscreen()
    }
  } catch (error) {
    showToast(`全屏切换失败：${errorDetail(error)}`, true)
  }
  syncMenuChecks()
}

async function withClipboardError(action: () => Promise<void>): Promise<void> {
  try {
    await action()
  } catch (error) {
    showToast(`剪贴板操作失败：${errorDetail(error)}`, true)
  }
}

function setNativeTitle(title: string): void {
  try {
    void getCurrentWindow()
      .setTitle(title)
      .catch(() => {})
  } catch {
    // 非 Tauri 环境（浏览器调试）忽略
  }
}

const initialTheme = loadTheme()
document.documentElement.dataset.theme = initialTheme

const editor: EditorHandle = createEditor(editorContainer, initialTheme, {
  onInput: (value) => {
    lastMarkdown = value
    controller.notifyInput(value)
    refreshStats(value)
    scheduleOutline()
  },
  onUploadImages: async (files) => {
    await imageSupport?.importFiles(files)
  },
})

await editor.ready
backToTop = setupBackToTop({
  button: backToTopButton,
  container: editorContainer,
  getScroller: () =>
    editor.isSourceMode()
      ? editorContainer.querySelector<HTMLElement>('.vditor-sv')
      : editorContainer,
})
setupCodeBlockEnhancements(editorContainer, { copyText: writeClipboardText })
setupTreeBlocks(editorContainer, { copyText: writeClipboardText })
setupIrBlockEditing(editorContainer)
setupIrInlineFormatting(editorContainer)
setupIrInlineCodeShortcut(editorContainer, () =>
  clickEditorToolbar('inline-code'),
)
setupIrListShortcut(editorContainer)
setupIrRuleShortcut(editorContainer)
const tableSupport = setupTableSupport({
  container: editorContainer,
  getMode: () => (editor.isSourceMode() ? 'sv' : 'ir'),
  captureSelection: () => editor.captureSelection(),
  insertMarkdownAt: (markdown, selection) => editor.insertMarkdownAt(markdown, selection),
})
setupTableResize(editorContainer)
setupIrHeadingPaste(editorContainer)
setupIrEmptyParagraphPaste(editorContainer)
setupBlockDragging(editorContainer, {
  isSourceMode: () => editor.isSourceMode(),
  onChange: () => editor.emitChange(),
})

function syncActivePath(oldPath: string, newPath: string): void {
  const current = controller.currentPath
  if (current === null) {
    return
  }
  const next = replacePathPrefix(current, oldPath, newPath)
  if (next !== null) {
    controller.updatePath(next)
  }
}

const tree = new FileTree(treeEl, {
  listDirectory,
  onSelectFile: (path) => {
    void controller.openPath(path)
  },
  onError: (message) => showToast(message, true),
  onRename: async (path, newName) => {
    const newPath = await renamePath(path, newName)
    syncActivePath(path, newPath)
    return newPath
  },
  confirmDelete: (entry) =>
    confirmAction({
      title: '删除确认',
      message: entry.isDir
        ? `确定删除目录“${entry.name}”及其中所有内容？此操作不可恢复。`
        : `确定删除文件“${entry.name}”？此操作不可恢复。`,
      confirmLabel: '删除',
    }),
  onDelete: async (path) => {
    await deletePath(path)
    const current = controller.currentPath
    if (current !== null && (isSamePath(current, path) || isPathInside(current, path))) {
      controller.detachPath()
    }
  },
  onMove: async (sourcePath, targetDir) => {
    const newPath = await movePath(sourcePath, targetDir)
    syncActivePath(sourcePath, newPath)
    return newPath
  },
  onCreateDirectory: (parentPath, name) => createDirectory(parentPath, name),
})

function onStateChange(state: DocumentState): void {
  imageSupport?.setDocumentPath(state.path)
  const title = windowTitle(state.path, state.dirty)
  if (title !== lastWindowTitle) {
    lastWindowTitle = title
    document.title = title
    setNativeTitle(title)
  }
  if (state.path !== lastActivePath) {
    lastActivePath = state.path
    tree.setActive(state.path)
  }
}

const controller = new DocumentController({
  gateway: tauriGateway,
  editor,
  promptUnsaved: askUnsaved,
  onStateChange,
  onDocumentLoaded: (content) => {
    lastMarkdown = content
    refreshStats(content)
    refreshOutline(content)
    backToTop?.update()
  },
  onError: (message) => showToast(message, true),
})

imageSupport = new ImageSupport({
  container: editorContainer,
  gateway: imageGateway,
  getDocumentPath: () => controller.currentPath,
  ensureDocumentPath: async () => {
    if (controller.currentPath) {
      return controller.currentPath
    }
    return (await controller.saveAs()) ? controller.currentPath : null
  },
  captureSelection: () => editor.captureSelection(),
  insertMarkdownAt: (markdown, selection) => editor.insertMarkdownAt(markdown, selection),
  onError: (message) => showToast(message, true),
})
imageSupport.start()
installDropGuard(window)

function applyTheme(theme: EditorTheme, persist: boolean): void {
  document.documentElement.dataset.theme = theme
  editor.setTheme(theme)
  if (persist) {
    saveTheme(theme)
  }
  syncMenuChecks()
}

async function openFolder(): Promise<void> {
  try {
    const folder = await chooseFolder()
    if (!folder) {
      return
    }
    if (!(await tree.setRoot(folder))) {
      return
    }
    currentFolder = folder
    folderNameEl.textContent = fileNameFromPath(folder)
    newDirButton.disabled = false
    showSidebarTab('files')
  } catch (error) {
    showToast(`打开文件夹失败：${errorDetail(error)}`, true)
  }
}

async function closeWindow(): Promise<void> {
  try {
    await getCurrentWindow().close()
  } catch (error) {
    showToast(`退出失败：${errorDetail(error)}`, true)
  }
}

const pageZoom = createZoomController(async (scale) => {
  try {
    await setWebviewZoom(scale)
    document.documentElement.style.removeProperty('zoom')
  } catch {
    document.documentElement.style.zoom = String(scale)
  }
})

async function handleCommand(command: MenuCommand): Promise<void> {
  try {
    switch (command) {
      case 'file.new':
        await controller.newDocument()
        break
      case 'file.open':
        await controller.openFile()
        break
      case 'file.open-folder':
        await openFolder()
        break
      case 'file.save':
        if (await controller.save()) {
          showToast('已保存', false, 1200, true)
        }
        break
      case 'file.save-as':
        if (await controller.saveAs()) {
          showToast('已保存', false, 1200, true)
        }
        break
      case 'file.quit':
        await closeWindow()
        break
      case 'edit.undo':
        clickEditorToolbar('undo')
        break
      case 'edit.redo':
        clickEditorToolbar('redo')
        break
      case 'edit.copy': {
        const selection = editor.getSelectionText()
        if (selection) {
          await withClipboardError(() => writeClipboardText(selection))
        }
        break
      }
      case 'edit.cut': {
        const selection = editor.getSelectionText()
        if (selection) {
          await withClipboardError(async () => {
            await writeClipboardText(selection)
            editor.deleteSelection()
          })
        }
        break
      }
      case 'edit.paste':
        await withClipboardError(async () => {
          const selection = editor.captureSelection()
          const text = await readClipboardText()
          if (!text) {
            return
          }
          if (tableSupport.canConvertPasteAt(selection)) {
            const table = tsvToMarkdown(text)
            if (table) {
              editor.insertMarkdownAt(table, selection)
              return
            }
          }
          let pasteText = text
          if (selection.mode === 'ir' && selection.range) {
            const reset = editorContainer.querySelector<HTMLElement>(
              '.vditor-ir .vditor-reset',
            )
            if (reset && isRangeInHeading(reset, selection.range)) {
              pasteText = normalizeHeadingPasteText(text)
            }
          }
          editor.insertText(pasteText)
        })
        break
      case 'edit.select-all':
        editor.selectAll()
        break
      case 'paragraph.h1':
        setEditorHeading(1)
        break
      case 'paragraph.h2':
        setEditorHeading(2)
        break
      case 'paragraph.h3':
        setEditorHeading(3)
        break
      case 'paragraph.h4':
        setEditorHeading(4)
        break
      case 'paragraph.h5':
        setEditorHeading(5)
        break
      case 'paragraph.h6':
        setEditorHeading(6)
        break
      case 'paragraph.p':
        setEditorHeading(0)
        break
      case 'paragraph.quote':
        clickEditorToolbar('quote')
        break
      case 'paragraph.ordered-list':
        clickEditorToolbar('ordered-list')
        break
      case 'paragraph.unordered-list':
        clickEditorToolbar('list')
        break
      case 'paragraph.task-list':
        clickEditorToolbar('check')
        break
      case 'paragraph.code-block':
        clickEditorToolbar('code')
        break
      case 'paragraph.math-block':
        editor.insertMathBlock()
        break
      case 'paragraph.table': {
        const selection = editor.captureSelection()
        const size = await askTableSize()
        if (size) {
          tableSupport.insertTable(size.rows, size.cols, selection)
        } else {
          editor.focus()
        }
        break
      }
      case 'format.bold':
        clickEditorToolbar('bold')
        break
      case 'format.italic':
        clickEditorToolbar('italic')
        break
      case 'format.strike':
        clickEditorToolbar('strike')
        break
      case 'format.inline-code':
        clickEditorToolbar('inline-code')
        break
      case 'format.link':
        clickEditorToolbar('link')
        break
      case 'format.image':
        pickerSelection = editor.captureSelection()
        imageInput.value = ''
        imageInput.click()
        break
      case 'view.source':
        toggleSourceMode()
        break
      case 'view.focus':
        toggleFocusMode()
        break
      case 'view.typewriter':
        toggleTypewriterMode()
        break
      case 'view.fullscreen':
        await toggleFullscreen()
        break
      case 'view.zoom-in':
        await pageZoom.zoomIn()
        break
      case 'view.zoom-out':
        await pageZoom.zoomOut()
        break
      case 'theme.light':
        applyTheme('light', true)
        break
      case 'theme.dark':
        applyTheme('dark', true)
        break
      case 'view.toggle-sidebar':
        toggleSidebar()
        break
      case 'view.outline':
        showSidebarTab('outline')
        break
      case 'view.files':
        showSidebarTab('files')
        break
      case 'help.about':
        showToast('Typora Lite v0.1.0')
        break
      default:
        console.debug('unhandled command', command)
    }
  } catch (error) {
    showToast(`操作失败：${errorDetail(error)}`, true)
  }
}

setupMenuBar(menubar, (command) => {
  void handleCommand(command)
})

tabFiles.addEventListener('click', () => toggleSidebarTab('files'))
tabOutline.addEventListener('click', () => toggleSidebarTab('outline'))
statusFiles.addEventListener('click', () => toggleSidebarTab('files'))
statusOutline.addEventListener('click', () => toggleSidebarTab('outline'))
sidebarToggle.addEventListener('click', toggleSidebar)
setupSidebarResize()
refreshButton.addEventListener('click', () => {
  if (currentFolder !== null) {
    void tree.refresh()
  }
})
newDirButton.addEventListener('click', () => {
  if (currentFolder !== null) {
    void tree.startNewDirectory()
  }
})

function isTreeInputFocused(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && active.classList.contains('tree-input')
}

bindShortcutHandler(window, {
  isModalOpen: () =>
    !unsavedModal.hidden ||
    isTableDialogOpen() ||
    isConfirmDialogOpen() ||
    isTreeInputFocused() ||
    tree.isMenuOpen(),
  onCommand: (command) => {
    void handleCommand(command)
  },
})

document.addEventListener('fullscreenchange', () => {
  syncMenuChecks()
})

editorContainer.addEventListener('input', scheduleTypewriterCenter, true)
editorContainer.addEventListener('keyup', scheduleTypewriterCenter, true)
document.addEventListener('selectionchange', scheduleTypewriterCenter)

let closing = false
try {
  void getCurrentWindow()
    .onCloseRequested(async (event) => {
      event.preventDefault()
      if (closing) {
        return
      }
      if (!(await controller.confirmUnsavedChanges())) {
        return
      }
      closing = true
      saveLastSession(controller.persistedSession())
      await getCurrentWindow().destroy()
    })
    .catch(() => {})
} catch {
  // 非 Tauri 环境忽略
}

document.title = windowTitle(null, false)
lastWindowTitle = document.title
lastMarkdown = ''
lastActivePath = null
setNativeTitle(document.title)
statusMode.textContent = '即时渲染'
syncMenuChecks()
refreshStats('')
refreshOutline('')
tree.setActive(null)
tree.setRoot(null)

let startupFile: string | null = null
try {
  startupFile = await getStartupFile()
} catch (error) {
  showToast(`读取启动文件失败：${errorDetail(error)}`, true)
}
if (startupFile) {
  await controller.openPath(startupFile)
} else {
  const lastSession = loadLastSession()
  if (lastSession && (lastSession.path !== null || lastSession.content !== '')) {
    controller.restoreSession(lastSession)
  }
}
