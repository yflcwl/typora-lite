export interface DirEntry {
  name: string
  path: string
  isDir: boolean
}

export interface FileTreeOptions {
  listDirectory(path: string): Promise<DirEntry[]>
  onSelectFile(path: string): void
  onError(message: string): void
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class FileTree {
  private rootPath: string | null = null
  private activePath: string | null = null

  constructor(
    private readonly rootEl: HTMLElement,
    private readonly options: FileTreeOptions,
  ) {}

  async setRoot(rootPath: string | null): Promise<void> {
    this.rootPath = rootPath
    this.rootEl.replaceChildren()
    if (rootPath === null) {
      const empty = document.createElement('div')
      empty.className = 'tree-empty'
      empty.textContent = '打开一个文件夹以查看 Markdown 文件'
      this.rootEl.appendChild(empty)
      return
    }
    await this.renderInto(this.rootEl, rootPath)
  }

  async refresh(): Promise<void> {
    if (this.rootPath === null) {
      return
    }
    this.rootEl.replaceChildren()
    await this.renderInto(this.rootEl, this.rootPath)
  }

  setActive(path: string | null): void {
    this.activePath = path
    this.updateActive()
  }

  private updateActive(): void {
    this.rootEl.querySelectorAll<HTMLElement>('.tree-file').forEach((element) => {
      element.classList.toggle(
        'active',
        this.activePath !== null && element.dataset.path === this.activePath,
      )
    })
  }

  private async renderInto(container: HTMLElement, dirPath: string): Promise<void> {
    let entries: DirEntry[]
    try {
      entries = await this.options.listDirectory(dirPath)
    } catch (error) {
      this.options.onError(errorDetail(error))
      return
    }
    for (const entry of entries) {
      container.appendChild(
        entry.isDir ? this.createDirectory(entry) : this.createFile(entry),
      )
    }
    this.updateActive()
  }

  private async loadChildren(container: HTMLElement, dirPath: string): Promise<void> {
    let entries: DirEntry[]
    try {
      entries = await this.options.listDirectory(dirPath)
    } catch (error) {
      this.options.onError(errorDetail(error))
      return
    }
    for (const entry of entries) {
      container.appendChild(
        entry.isDir ? this.createDirectory(entry) : this.createFile(entry),
      )
    }
    this.updateActive()
  }

  private createFile(entry: DirEntry): HTMLElement {
    const wrapper = document.createElement('div')
    wrapper.className = 'tree-item'

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tree-file'
    button.dataset.path = entry.path
    button.title = entry.path
    button.textContent = entry.name
    button.addEventListener('click', () => {
      this.options.onSelectFile(entry.path)
    })

    wrapper.appendChild(button)
    return wrapper
  }

  private createDirectory(entry: DirEntry): HTMLElement {
    const wrapper = document.createElement('div')
    wrapper.className = 'tree-item'

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tree-dir'
    button.dataset.path = entry.path
    button.title = entry.path
    button.textContent = entry.name

    const children = document.createElement('div')
    children.className = 'tree-children'
    children.hidden = true

    let loaded = false
    let loading = false

    button.addEventListener('click', () => {
      const willOpen = Boolean(children.hidden)
      children.hidden = !willOpen
      wrapper.classList.toggle('open', willOpen)
      if (!willOpen || loaded || loading) {
        return
      }
      loading = true
      void this.loadChildren(children, entry.path)
        .then(() => {
          loaded = true
        })
        .finally(() => {
          loading = false
        })
    })

    wrapper.appendChild(button)
    wrapper.appendChild(children)
    return wrapper
  }
}
