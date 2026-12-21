import './styles.css'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { askUnsaved } from './confirm'
import { createEditor, type EditorHandle, type EditorTheme } from './editor'
import { fileNameFromPath, windowTitle } from './file-state'
import { DocumentController, type DocumentState } from './files'
import { setMenuChecked, setupMenuBar, type MenuCommand } from './menu'
import { extractHeadings, renderOutline } from './outline'
import { shortcutToCommand } from './shortcuts'
import { countStats, formatStats } from './stats'
import { chooseFolder, listDirectory, tauriGateway } from './tauri'
import { FileTree } from './tree'

const THEME_KEY = 'typora-lite:theme'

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
const folderNameEl = byId<HTMLElement>('folder-name')
const statusCount = byId<HTMLElement>('status-count')
const statusMode = byId<HTMLElement>('status-mode')
const sidebar = byId<HTMLElement>('sidebar')
const panelFiles = byId<HTMLElement>('panel-files')
const panelOutline = byId<HTMLElement>('panel-outline')
const tabFiles = byId<HTMLButtonElement>('tab-files')
const tabOutline = byId<HTMLButtonElement>('tab-outline')
const refreshButton = byId<HTMLButtonElement>('btn-refresh')
const toastEl = byId<HTMLElement>('toast')
const unsavedModal = byId<HTMLElement>('unsaved-modal')

let toastTimer: number | null = null
function showToast(message: string, isError = false, ms?: number): void {
  toastEl.textContent = message
  toastEl.classList.toggle('toast--error', isError)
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

function refreshStats(): void {
  statusCount.textContent = formatStats(countStats(editor.getValue()))
}

function refreshOutline(): void {
  const headings = extractHeadings(editor.getValue())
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
    refreshOutline()
  }, 200)
}

function syncMenuChecks(): void {
  setMenuChecked(menubar, 'theme.light', document.documentElement.dataset.theme === 'light')
  setMenuChecked(menubar, 'theme.dark', document.documentElement.dataset.theme === 'dark')
  setMenuChecked(menubar, 'view.toggle-sidebar', !sidebar.classList.contains('collapsed'))
  setMenuChecked(menubar, 'view.source', editor.isSourceMode())
  setMenuChecked(menubar, 'view.focus', document.documentElement.classList.contains('focus-mode'))
  setMenuChecked(menubar, 'view.typewriter', typewriterOn)
  setMenuChecked(menubar, 'view.fullscreen', Boolean(document.fullscreenElement))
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
  onInput: () => {
    controller.notifyInput()
    refreshStats()
    scheduleOutline()
  },
})

await editor.ready

const tree = new FileTree(treeEl, {
  listDirectory,
  onSelectFile: (path) => {
    void controller.openPath(path)
  },
  onError: (message) => showToast(message, true),
})

function onStateChange(state: DocumentState): void {
  const title = windowTitle(state.path, state.dirty)
  document.title = title
  setNativeTitle(title)
  tree.setActive(state.path)
  refreshOutline()
  refreshStats()
}

const controller = new DocumentController({
  gateway: tauriGateway,
  editor,
  promptUnsaved: askUnsaved,
  onStateChange,
  onError: (message) => showToast(message, true),
})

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
    currentFolder = folder
    folderNameEl.textContent = fileNameFromPath(folder)
    await tree.setRoot(folder)
    showSidebarTab('files')
  } catch (error) {
    showToast(`打开文件夹失败：${errorDetail(error)}`, true)
  }
}

function closeWindow(): void {
  try {
    void getCurrentWindow()
      .close()
      .catch((error) => showToast(`退出失败：${errorDetail(error)}`, true))
  } catch (error) {
    showToast(`退出失败：${errorDetail(error)}`, true)
  }
}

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
          showToast('已保存')
        }
        break
      case 'file.save-as':
        if (await controller.saveAs()) {
          showToast('已保存')
        }
        break
      case 'file.quit':
        closeWindow()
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

tabFiles.addEventListener('click', () => showSidebarTab('files'))
tabOutline.addEventListener('click', () => showSidebarTab('outline'))
refreshButton.addEventListener('click', () => {
  if (currentFolder !== null) {
    void tree.refresh()
  }
})

window.addEventListener('keydown', (event) => {
  if (!unsavedModal.hidden) {
    return
  }
  const command = shortcutToCommand(event)
  if (!command) {
    return
  }
  event.preventDefault()
  void handleCommand(command)
})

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
      await getCurrentWindow().destroy()
    })
    .catch(() => {})
} catch {
  // 非 Tauri 环境忽略
}

document.title = windowTitle(null, false)
setNativeTitle(document.title)
statusMode.textContent = '即时渲染'
syncMenuChecks()
refreshStats()
refreshOutline()
tree.setRoot(null)
