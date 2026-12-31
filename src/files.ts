import {
  fileNameFromPath,
  isDirty,
  suggestDocumentFileName,
  type UnsavedChoice,
} from './file-state'
import type { LastSession } from './session'

export interface FileGateway {
  read(path: string): Promise<string>
  write(path: string, content: string): Promise<void>
  chooseFile(): Promise<string | null>
  chooseSavePath(defaultPath: string): Promise<string | null>
}

export interface EditorPort {
  getValue(): string
  setValue(markdown: string): void
}

export interface DocumentState {
  path: string | null
  dirty: boolean
}

export interface DocumentControllerOptions {
  gateway: FileGateway
  editor: EditorPort
  promptUnsaved: (fileName: string) => Promise<UnsavedChoice>
  onStateChange?: (state: DocumentState) => void
  onDocumentLoaded?: (content: string) => void
  onError?: (message: string) => void
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class DocumentController {
  private path: string | null = null
  private savedContent: string

  constructor(private readonly options: DocumentControllerOptions) {
    this.savedContent = options.editor.getValue()
  }

  get currentPath(): string | null {
    return this.path
  }

  isDirty(): boolean {
    return isDirty(this.options.editor.getValue(), this.savedContent)
  }

  notifyInput(content?: string): void {
    this.emitState(content)
  }

  updatePath(path: string): void {
    if (this.path === null) {
      return
    }
    this.path = path
    this.emitState()
  }

  detachPath(): void {
    if (this.path === null) {
      return
    }
    this.path = null
    this.emitState()
  }

  async confirmUnsavedChanges(): Promise<boolean> {
    if (!this.isDirty()) {
      return true
    }
    const choice = await this.options.promptUnsaved(fileNameFromPath(this.path))
    if (choice === 'cancel') {
      return false
    }
    if (choice === 'discard') {
      return true
    }
    return this.save()
  }

  persistedSession(): LastSession {
    return {
      path: this.path,
      content: this.savedContent,
      savedContent: this.savedContent,
    }
  }

  restoreSession(session: LastSession): void {
    this.options.editor.setValue(session.content)
    const restored = this.options.editor.getValue()
    this.path = session.path
    this.savedContent =
      session.content === session.savedContent
        ? restored
        : session.savedContent
    this.options.onDocumentLoaded?.(restored)
    this.emitState(restored)
  }

  async newDocument(): Promise<boolean> {
    if (!(await this.confirmUnsavedChanges())) {
      return false
    }
    this.load(null, '')
    return true
  }

  async openFile(): Promise<boolean> {
    let chosen: string | null
    try {
      chosen = await this.options.gateway.chooseFile()
    } catch (error) {
      this.reportError('打开文件失败', error)
      return false
    }
    if (!chosen) {
      return false
    }
    return this.openPath(chosen)
  }

  async openPath(path: string): Promise<boolean> {
    if (path === this.path) {
      return true
    }
    if (!(await this.confirmUnsavedChanges())) {
      return false
    }
    try {
      const content = await this.options.gateway.read(path)
      this.load(path, content)
      return true
    } catch (error) {
      this.reportError('打开文件失败', error)
      return false
    }
  }

  async save(): Promise<boolean> {
    if (this.path === null) {
      return this.saveAs()
    }
    return this.writeTo(this.path)
  }

  async saveAs(): Promise<boolean> {
    let selected: string | null
    try {
      const defaultName = this.path
        ? fileNameFromPath(this.path)
        : suggestDocumentFileName(this.options.editor.getValue())
      selected = await this.options.gateway.chooseSavePath(defaultName)
    } catch (error) {
      this.reportError('保存失败', error)
      return false
    }
    if (!selected) {
      return false
    }
    return this.writeTo(selected)
  }

  private load(path: string | null, content: string): void {
    this.options.editor.setValue(content)
    this.path = path
    this.savedContent = this.options.editor.getValue()
    this.options.onDocumentLoaded?.(this.savedContent)
    this.emitState(this.savedContent)
  }

  private async writeTo(path: string): Promise<boolean> {
    const content = this.options.editor.getValue()
    try {
      await this.options.gateway.write(path, content)
    } catch (error) {
      this.reportError('保存失败', error)
      return false
    }
    this.path = path
    this.savedContent = content
    this.emitState(content)
    return true
  }

  private emitState(content?: string): void {
    const current = content ?? this.options.editor.getValue()
    this.options.onStateChange?.({
      path: this.path,
      dirty: isDirty(current, this.savedContent),
    })
  }

  private reportError(prefix: string, error: unknown): void {
    this.options.onError?.(`${prefix}：${errorDetail(error)}`)
  }
}
