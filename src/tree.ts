import {
  isPathInside,
  isSamePath,
  parentDirectory,
  pathKey,
  replacePathPrefix,
} from './path-utils'

export interface DirEntry {
  name: string
  path: string
  isDir: boolean
}

export interface FileTreeOptions {
  listDirectory(path: string): Promise<DirEntry[]>
  onSelectFile(path: string): void
  onError(message: string): void
  onRename?(path: string, newName: string): Promise<string>
  onDelete?(path: string): Promise<void>
  confirmDelete?(entry: DirEntry): Promise<boolean>
  onMove?(sourcePath: string, targetDir: string): Promise<string>
  onCreateDirectory?(parentPath: string, name: string): Promise<string>
  pollIntervalMs?: number
}

type EditingState =
  | { kind: 'rename'; path: string; draft: string; submitting?: boolean }
  | { kind: 'create'; parentPath: string; draft: string; submitting?: boolean }

interface DraggingState {
  path: string
  isDir: boolean
}

const DEFAULT_POLL_INTERVAL = 1500

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function entriesEqual(left: DirEntry[] | undefined, right: DirEntry[]): boolean {
  return left !== undefined && JSON.stringify(left) === JSON.stringify(right)
}

export class FileTree {
  private rootPath: string | null = null
  private activePath: string | null = null
  private readonly expanded = new Map<string, string>()
  private readonly cache = new Map<string, DirEntry[]>()
  private editing: EditingState | null = null
  private dragging: DraggingState | null = null
  private menuEl: HTMLElement | null = null
  private menuCleanup: (() => void) | null = null
  private timer: number | null = null
  private polling = false
  private disposed = false
  private generation = 0

  constructor(
    private readonly rootEl: HTMLElement,
    private readonly options: FileTreeOptions,
  ) {
    this.rootEl.addEventListener('contextmenu', this.onRootContextMenu)
    this.rootEl.addEventListener('dragover', this.onRootDragOver)
    this.rootEl.addEventListener('dragleave', this.onRootDragLeave)
    this.rootEl.addEventListener('drop', this.onRootDrop)
  }

  async setRoot(rootPath: string | null): Promise<boolean> {
    if (this.disposed) {
      return false
    }
    this.generation += 1
    const generation = this.generation
    this.stopPolling()
    this.closeMenu()
    this.editing = null
    this.dragging = null
    if (rootPath === null) {
      this.expanded.clear()
      this.cache.clear()
      this.rootPath = null
      this.rootEl.replaceChildren()
      return true
    }
    let entries: DirEntry[]
    try {
      entries = await this.options.listDirectory(rootPath)
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        this.options.onError(errorDetail(error))
        if (this.rootPath !== null) {
          this.startPolling()
        }
      }
      return false
    }
    if (generation !== this.generation || this.disposed) {
      return false
    }
    this.expanded.clear()
    this.cache.clear()
    this.rootPath = rootPath
    this.rootEl.replaceChildren()
    this.cache.set(pathKey(rootPath), entries)
    this.render()
    this.startPolling()
    return true
  }

  async refresh(): Promise<void> {
    if (
      this.rootPath === null ||
      this.disposed ||
      this.editing !== null ||
      this.dragging !== null
    ) {
      return
    }
    const generation = this.generation
    const rootPath = this.rootPath
    let rootEntries: DirEntry[]
    try {
      rootEntries = await this.options.listDirectory(rootPath)
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        this.options.onError(errorDetail(error))
      }
      return
    }
    if (generation !== this.generation || this.disposed) {
      return
    }
    const nextCache = new Map<string, DirEntry[]>()
    nextCache.set(pathKey(rootPath), rootEntries)
    const expanded = Array.from(this.expanded.entries())
    const failedKeys: string[] = []
    for (const [key, dirPath] of expanded) {
      try {
        const entries = await this.options.listDirectory(dirPath)
        nextCache.set(key, entries)
      } catch {
        failedKeys.push(key)
      }
    }
    if (
      generation !== this.generation ||
      this.disposed ||
      this.editing !== null ||
      this.dragging !== null
    ) {
      return
    }
    for (const key of failedKeys) {
      this.expanded.delete(key)
    }
    this.cache.clear()
    for (const [key, entries] of nextCache) {
      this.cache.set(key, entries)
    }
    this.render()
  }

  setActive(path: string | null): void {
    this.activePath = path
    this.updateActive()
  }

  async startNewDirectory(parentPath?: string): Promise<void> {
    if (this.rootPath === null || this.disposed) {
      return
    }
    this.closeMenu()
    const generation = this.generation
    const target = parentPath ?? this.rootPath
    const key = pathKey(target)
    if (!this.cache.has(key)) {
      this.expand(target)
      try {
        const entries = await this.options.listDirectory(target)
        if (generation !== this.generation || this.disposed) {
          return
        }
        this.cache.set(key, entries)
      } catch (error) {
        if (generation !== this.generation || this.disposed) {
          return
        }
        this.options.onError(errorDetail(error))
        return
      }
    }
    if (generation !== this.generation || this.disposed) {
      return
    }
    this.expand(target)
    this.editing = { kind: 'create', parentPath: target, draft: '' }
    this.render()
  }

  isMenuOpen(): boolean {
    return this.menuEl !== null
  }

  dispose(): void {
    this.disposed = true
    this.generation += 1
    this.stopPolling()
    this.closeMenu()
    this.editing = null
    this.dragging = null
    this.rootPath = null
    this.cache.clear()
    this.expanded.clear()
    this.rootEl.replaceChildren()
    this.rootEl.classList.remove('drop-target-root')
    this.rootEl.removeEventListener('contextmenu', this.onRootContextMenu)
    this.rootEl.removeEventListener('dragover', this.onRootDragOver)
    this.rootEl.removeEventListener('dragleave', this.onRootDragLeave)
    this.rootEl.removeEventListener('drop', this.onRootDrop)
  }

  private updateActive(): void {
    this.rootEl.querySelectorAll<HTMLElement>('.tree-file').forEach((element) => {
      element.classList.toggle(
        'active',
        this.activePath !== null && isSamePath(element.dataset.path ?? '', this.activePath),
      )
    })
  }

  private render(): void {
    if (this.disposed) {
      return
    }
    if (this.rootPath === null) {
      this.rootEl.replaceChildren()
      return
    }
    this.rootEl.replaceChildren()
    const entries = this.cache.get(pathKey(this.rootPath)) ?? []
    for (const entry of entries) {
      this.rootEl.appendChild(this.createEntry(entry))
    }
    if (this.editing?.kind === 'create' && isSamePath(this.editing.parentPath, this.rootPath)) {
      const row = document.createElement('div')
      row.className = 'tree-item tree-input-row'
      this.rootEl.appendChild(row)
      this.renderInput(row, this.editing, null)
    }
    this.updateActive()
    const input = this.rootEl.querySelector<HTMLInputElement>('.tree-input')
    if (input) {
      input.focus()
      if (this.editing?.kind === 'rename') {
        input.select()
      }
    }
  }

  private createEntry(entry: DirEntry): HTMLElement {
    const wrapper = document.createElement('div')
    wrapper.className = entry.isDir ? 'tree-item tree-item--dir' : 'tree-item'
    wrapper.dataset.path = entry.path

    const renaming =
      this.editing?.kind === 'rename' && isSamePath(this.editing.path, entry.path)
    if (renaming && this.editing) {
      this.renderInput(wrapper, this.editing, entry)
      return wrapper
    }

    const button = document.createElement('button')
    button.type = 'button'
    button.className = entry.isDir ? 'tree-dir' : 'tree-file'
    button.dataset.path = entry.path
    button.title = entry.path
    button.textContent = entry.name
    button.draggable = true

    button.addEventListener('dragstart', (event) => {
      this.dragging = { path: entry.path, isDir: entry.isDir }
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', entry.path)
        event.dataTransfer.setData('application/x-typora-lite-path', entry.path)
      }
    })
    button.addEventListener('dragend', () => {
      this.clearDrag()
    })
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.showContextMenu(entry, event.clientX, event.clientY)
    })

    if (!entry.isDir) {
      button.addEventListener('click', () => {
        if (this.editing?.kind === 'rename' && isSamePath(this.editing.path, entry.path)) {
          return
        }
        this.options.onSelectFile(entry.path)
      })
      wrapper.appendChild(button)
      return wrapper
    }

    const children = document.createElement('div')
    children.className = 'tree-children'
    const open = this.expanded.has(pathKey(entry.path))
    children.hidden = !open
    wrapper.classList.toggle('open', open)

    if (open) {
      const childEntries = this.cache.get(pathKey(entry.path)) ?? []
      for (const child of childEntries) {
        children.appendChild(this.createEntry(child))
      }
      if (
        this.editing?.kind === 'create' &&
        isSamePath(this.editing.parentPath, entry.path)
      ) {
        const row = document.createElement('div')
        row.className = 'tree-item tree-input-row'
        children.appendChild(row)
        this.renderInput(row, this.editing, null)
      }
    }

    button.addEventListener('click', () => {
      void this.toggleDirectory(entry)
    })

    wrapper.addEventListener('dragover', (event) => {
      if (!this.canDropInto(entry.path)) {
        event.stopPropagation()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      this.rootEl.classList.remove('drop-target-root')
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
      }
      wrapper.classList.add('drop-target')
    })
    wrapper.addEventListener('dragleave', (event) => {
      if (!wrapper.contains(event.relatedTarget as Node | null)) {
        wrapper.classList.remove('drop-target')
      }
    })
    wrapper.addEventListener('drop', (event) => {
      if (!this.canDropInto(entry.path)) {
        event.stopPropagation()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      wrapper.classList.remove('drop-target')
      const source = this.dragging?.path
      this.clearDrag()
      if (source) {
        void this.moveEntry(source, entry.path)
      }
    })

    wrapper.appendChild(button)
    wrapper.appendChild(children)
    return wrapper
  }

  private renderInput(
    container: HTMLElement,
    editing: EditingState,
    entry: DirEntry | null,
  ): void {
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'tree-input'
    input.value = editing.draft
    input.setAttribute('aria-label', entry ? '重命名' : '新建目录')

    input.addEventListener('input', () => {
      if (this.editing === editing) {
        editing.draft = input.value
      }
    })

    const cancel = (): void => {
      if (editing.submitting || this.editing !== editing) {
        return
      }
      this.editing = null
      this.render()
    }

    const submit = async (fromBlur: boolean): Promise<void> => {
      if (editing.submitting || this.editing !== editing) {
        return
      }
      const value = input.value.trim()
      if (entry) {
        if (value === entry.name) {
          cancel()
          return
        }
        if (value === '') {
          if (fromBlur) {
            cancel()
            return
          }
          this.options.onError('名称不能为空')
          return
        }
        if (!this.options.onRename) {
          cancel()
          return
        }
        editing.submitting = true
        try {
          const newPath = await this.options.onRename(entry.path, value)
          if (this.editing === editing) {
            this.editing = null
          }
          this.applyMovedPath(entry.path, newPath)
          await this.reloadAfterMutation()
        } catch (error) {
          editing.submitting = false
          this.options.onError(errorDetail(error))
          if (input.isConnected) {
            input.focus()
            input.select()
          }
        }
        return
      }

      if (editing.kind !== 'create') {
        cancel()
        return
      }
      const parentPath = editing.parentPath
      if (value === '') {
        if (fromBlur) {
          cancel()
          return
        }
        this.options.onError('名称不能为空')
        return
      }
      if (!this.options.onCreateDirectory) {
        cancel()
        return
      }
      editing.submitting = true
      try {
        await this.options.onCreateDirectory(parentPath, value)
        if (this.editing === editing) {
          this.editing = null
        }
        await this.reloadAfterMutation()
      } catch (error) {
        editing.submitting = false
        this.options.onError(errorDetail(error))
        if (input.isConnected) {
          input.focus()
          input.select()
        }
      }
    }

    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) {
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        void submit(false)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }
    })
    input.addEventListener('blur', () => {
      void submit(true)
    })
    container.appendChild(input)
  }

  private async toggleDirectory(entry: DirEntry): Promise<void> {
    if (this.rootPath === null || this.disposed) {
      return
    }
    const key = pathKey(entry.path)
    if (this.expanded.has(key)) {
      this.expanded.delete(key)
      this.render()
      return
    }
    const generation = this.generation
    this.expanded.set(key, entry.path)
    if (!this.cache.has(key)) {
      try {
        const entries = await this.options.listDirectory(entry.path)
        if (generation !== this.generation || this.disposed) {
          return
        }
        this.cache.set(key, entries)
      } catch (error) {
        if (generation !== this.generation || this.disposed) {
          return
        }
        this.expanded.delete(key)
        this.options.onError(errorDetail(error))
        return
      }
    }
    this.render()
  }

  private async reloadAfterMutation(): Promise<void> {
    if (this.disposed || this.editing !== null) {
      return
    }
    this.cache.clear()
    await this.refresh()
  }

  private applyMovedPath(oldPath: string, newPath: string): void {
    const next = new Map<string, string>()
    for (const dirPath of this.expanded.values()) {
      const mapped = replacePathPrefix(dirPath, oldPath, newPath)
      const finalPath = mapped ?? dirPath
      next.set(pathKey(finalPath), finalPath)
    }
    this.expanded.clear()
    for (const [key, value] of next) {
      this.expanded.set(key, value)
    }
  }

  private expand(path: string): void {
    this.expanded.set(pathKey(path), path)
  }

  private canDropInto(targetDir: string): boolean {
    if (!this.dragging) {
      return false
    }
    if (isSamePath(this.dragging.path, targetDir)) {
      return false
    }
    if (isPathInside(targetDir, this.dragging.path)) {
      return false
    }
    const parent = parentDirectory(this.dragging.path)
    if (parent !== null && isSamePath(parent, targetDir)) {
      return false
    }
    return true
  }

  private clearDrag(): void {
    this.dragging = null
    this.rootEl.classList.remove('drop-target-root')
    this.rootEl.querySelectorAll('.drop-target').forEach((element) => {
      element.classList.remove('drop-target')
    })
  }

  private async moveEntry(sourcePath: string, targetDir: string): Promise<void> {
    if (!this.options.onMove || this.rootPath === null || this.disposed) {
      return
    }
    const generation = this.generation
    try {
      const newPath = await this.options.onMove(sourcePath, targetDir)
      if (generation !== this.generation || this.disposed) {
        return
      }
      this.applyMovedPath(sourcePath, newPath)
      this.expand(targetDir)
      await this.reloadAfterMutation()
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        this.options.onError(errorDetail(error))
      }
    }
  }

  private async deleteEntry(entry: DirEntry): Promise<void> {
    if (!this.options.onDelete || this.disposed) {
      return
    }
    const generation = this.generation
    try {
      if (this.options.confirmDelete && !(await this.options.confirmDelete(entry))) {
        return
      }
      if (generation !== this.generation || this.disposed) {
        return
      }
      await this.options.onDelete(entry.path)
      if (generation !== this.generation || this.disposed) {
        return
      }
      this.cache.delete(pathKey(entry.path))
      for (const [key, dirPath] of Array.from(this.expanded.entries())) {
        if (isSamePath(dirPath, entry.path) || isPathInside(dirPath, entry.path)) {
          this.expanded.delete(key)
        }
      }
      await this.reloadAfterMutation()
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        this.options.onError(errorDetail(error))
      }
    }
  }

  private startPolling(): void {
    this.stopPolling()
    const interval = this.options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL
    if (interval <= 0 || this.disposed) {
      return
    }
    this.timer = window.setInterval(() => {
      void this.poll()
    }, interval)
  }

  private stopPolling(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
  }

  private async poll(): Promise<void> {
    if (
      this.rootPath === null ||
      this.polling ||
      this.editing !== null ||
      this.dragging !== null ||
      this.disposed
    ) {
      return
    }
    this.polling = true
    const generation = this.generation
    try {
      const rootPath = this.rootPath
      let rootEntries: DirEntry[]
      try {
        rootEntries = await this.options.listDirectory(rootPath)
      } catch {
        return
      }
      const isStale = (): boolean =>
        generation !== this.generation ||
        this.disposed ||
        this.rootPath !== rootPath ||
        this.editing !== null ||
        this.dragging !== null
      if (isStale()) {
        return
      }
      const nextCache = new Map<string, DirEntry[]>()
      nextCache.set(pathKey(rootPath), rootEntries)
      let changed = !entriesEqual(this.cache.get(pathKey(rootPath)), rootEntries)
      const expanded = Array.from(this.expanded.entries())
      const failedKeys: string[] = []
      for (const [key, dirPath] of expanded) {
        try {
          const entries = await this.options.listDirectory(dirPath)
          if (isStale()) {
            return
          }
          nextCache.set(key, entries)
          if (!entriesEqual(this.cache.get(key), entries)) {
            changed = true
          }
        } catch {
          failedKeys.push(key)
          changed = true
          if (isStale()) {
            return
          }
        }
      }
      if (isStale()) {
        return
      }
      for (const key of failedKeys) {
        this.expanded.delete(key)
      }
      this.cache.clear()
      for (const [key, entries] of nextCache) {
        this.cache.set(key, entries)
      }
      if (changed) {
        this.render()
      }
    } finally {
      this.polling = false
    }
  }

  private readonly onRootContextMenu = (event: MouseEvent): void => {
    const target = event.target as Element | null
    if (target && target.closest('.tree-dir, .tree-file, .tree-input')) {
      return
    }
    event.preventDefault()
    this.showContextMenu(null, event.clientX, event.clientY)
  }

  private readonly onRootDragOver = (event: DragEvent): void => {
    if (!this.dragging || this.rootPath === null) {
      return
    }
    const target = event.target as Element | null
    if (target && target.closest('.tree-item')) {
      return
    }
    const parent = parentDirectory(this.dragging.path)
    if (parent !== null && isSamePath(parent, this.rootPath)) {
      return
    }
    event.preventDefault()
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move'
    }
    this.rootEl.classList.add('drop-target-root')
  }

  private readonly onRootDragLeave = (event: DragEvent): void => {
    if (!this.rootEl.contains(event.relatedTarget as Node | null)) {
      this.rootEl.classList.remove('drop-target-root')
    }
  }

  private readonly onRootDrop = (event: DragEvent): void => {
    if (!this.dragging || this.rootPath === null) {
      return
    }
    const targetEl = event.target as Element | null
    if (targetEl && targetEl.closest('.tree-item')) {
      return
    }
    const parent = parentDirectory(this.dragging.path)
    if (parent !== null && isSamePath(parent, this.rootPath)) {
      return
    }
    event.preventDefault()
    const source = this.dragging.path
    const target = this.rootPath
    this.clearDrag()
    void this.moveEntry(source, target)
  }

  private showContextMenu(entry: DirEntry | null, x: number, y: number): void {
    this.closeMenu()
    const menu = document.createElement('div')
    menu.className = 'tree-context-menu'
    menu.setAttribute('role', 'menu')

    const items: Array<{ action: string; label: string; run: () => void }> = []
    if (entry === null || entry.isDir) {
      items.push({
        action: 'new-dir',
        label: '新建目录',
        run: () => {
          void this.startNewDirectory(entry?.path)
        },
      })
    }
    if (entry !== null) {
      items.push({
        action: 'rename',
        label: '重命名',
        run: () => {
          this.editing = { kind: 'rename', path: entry.path, draft: entry.name }
          this.render()
        },
      })
      items.push({
        action: 'delete',
        label: '删除',
        run: () => {
          void this.deleteEntry(entry)
        },
      })
    }

    for (const item of items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'tree-context-item'
      button.dataset.action = item.action
      button.setAttribute('role', 'menuitem')
      button.textContent = item.label
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        this.closeMenu()
        item.run()
      })
      menu.appendChild(button)
    }

    document.body.appendChild(menu)
    const rect = menu.getBoundingClientRect()
    const left = Math.max(4, Math.min(x, window.innerWidth - rect.width - 4))
    const top = Math.max(4, Math.min(y, window.innerHeight - rect.height - 4))
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    this.menuEl = menu

    const onPointerDown = (event: MouseEvent): void => {
      if (!menu.contains(event.target as Node)) {
        this.closeMenu()
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.closeMenu()
      }
    }
    const onScroll = (): void => {
      this.closeMenu()
    }
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScroll, true)
    this.menuCleanup = () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScroll, true)
      menu.remove()
    }
  }

  private closeMenu(): void {
    this.menuCleanup?.()
    this.menuCleanup = null
    this.menuEl = null
  }
}
