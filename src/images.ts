export const IMAGE_FILE_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'ico',
] as const

const IMAGE_MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
}

const NON_LOCAL_SRC_PATTERN = /^(?:https?:|data:|blob:|file:)/i

export interface ImageGateway {
  saveImage(documentPath: string, fileName: string, bytes: Uint8Array): Promise<string>
  readImage(documentPath: string, imageSrc: string): Promise<ArrayBuffer>
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.')
  return index === -1 ? '' : name.slice(index + 1).toLowerCase()
}

export function imageMimeType(src: string): string {
  return IMAGE_MIME_TYPES[extensionOf(src)] ?? 'application/octet-stream'
}

export function isLocalImageSrc(src: string): boolean {
  const trimmed = src.trim()
  return trimmed !== '' && !NON_LOCAL_SRC_PATTERN.test(trimmed)
}

export function isSupportedImageFileName(name: string): boolean {
  return (IMAGE_FILE_EXTENSIONS as readonly string[]).includes(extensionOf(name))
}

export function buildImageMarkdown(relativePath: string): string {
  const fileName = relativePath.slice(relativePath.lastIndexOf('/') + 1)
  const stem = fileName.slice(0, fileName.lastIndexOf('.'))
  const alt = stem.replace(/[\\[\]]/g, '\\$&')
  return `![${alt}](${relativePath})`
}

export function installDropGuard(target: Window): () => void {
  const preventDragover = (event: Event): void => {
    event.preventDefault()
  }
  const preventDropOutsideEditor = (event: DragEvent): void => {
    const eventTarget = event.target
    if (
      eventTarget instanceof Element &&
      eventTarget.closest('.vditor-ir .vditor-reset, .vditor-sv')
    ) {
      return
    }
    event.preventDefault()
  }
  target.addEventListener('dragover', preventDragover)
  target.addEventListener('drop', preventDropOutsideEditor)
  return () => {
    target.removeEventListener('dragover', preventDragover)
    target.removeEventListener('drop', preventDropOutsideEditor)
  }
}

export interface EditorSelectionSnapshot {
  mode: 'ir' | 'sv'
  range: Range | null
  start: number
  end: number
}

export interface ImageSupportOptions {
  container: HTMLElement
  gateway: ImageGateway
  getDocumentPath(): string | null
  ensureDocumentPath(): Promise<string | null>
  captureSelection(): EditorSelectionSnapshot
  insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void
  onError(message: string): void
}

export class ImageSupport {
  private documentPath: string | null = null
  private observer: MutationObserver | null = null
  private cache = new Map<string, Promise<string | null>>()
  private objectUrls = new Set<string>()

  constructor(private readonly options: ImageSupportOptions) {}

  start(): void {
    const reset = this.options.container.querySelector<HTMLElement>(
      '.vditor-ir .vditor-reset',
    )
    if (!reset) {
      return
    }
    this.documentPath = this.options.getDocumentPath()
    this.observer = new MutationObserver(() => this.scan())
    this.observer.observe(reset, { childList: true, subtree: true })
    this.scan()
  }

  setDocumentPath(path: string | null): void {
    if (path === this.documentPath) {
      return
    }
    this.clearCache()
    this.documentPath = path
    this.scan()
  }

  async importFiles(
    files: File[],
    selection: EditorSelectionSnapshot = this.options.captureSelection(),
  ): Promise<void> {
    const supported = files.filter((file) => isSupportedImageFileName(file.name))
    if (supported.length === 0) {
      this.options.onError('没有可插入的图片文件')
      return
    }
    let documentPath = this.options.getDocumentPath()
    if (!documentPath) {
      documentPath = await this.options.ensureDocumentPath()
      if (!documentPath) {
        return
      }
    }
    const markdowns: string[] = []
    for (const file of supported) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const relativePath = await this.options.gateway.saveImage(
          documentPath,
          file.name,
          bytes,
        )
        markdowns.push(buildImageMarkdown(relativePath))
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        this.options.onError(`图片保存失败：${detail}`)
      }
    }
    if (markdowns.length > 0) {
      this.options.insertMarkdownAt(markdowns.join('\n'), selection)
    }
  }

  dispose(): void {
    this.observer?.disconnect()
    this.observer = null
    this.clearCache()
  }

  private scan(): void {
    const documentPath = this.documentPath
    if (!documentPath) {
      return
    }
    const reset = this.options.container.querySelector<HTMLElement>(
      '.vditor-ir .vditor-reset',
    )
    if (!reset) {
      return
    }
    reset
      .querySelectorAll<HTMLElement>('.vditor-ir__node[data-type="img"]')
      .forEach((node) => {
        const marker = node.querySelector<HTMLElement>('.vditor-ir__marker--link')
        const img = node.querySelector<HTMLImageElement>('img')
        const rawSrc = marker?.textContent?.trim() ?? ''
        if (!img || !rawSrc || !isLocalImageSrc(rawSrc)) {
          return
        }
        const key = `${documentPath}\0${rawSrc}`
        let pending = this.cache.get(key)
        if (!pending) {
          pending = this.options.gateway
            .readImage(documentPath, rawSrc)
            .then((bytes) => {
              if (this.documentPath !== documentPath || this.cache.get(key) !== pending) {
                return null
              }
              const url = URL.createObjectURL(
                new Blob([bytes], { type: imageMimeType(rawSrc) }),
              )
              this.objectUrls.add(url)
              return url
            })
            .catch(() => null)
          this.cache.set(key, pending)
        }
        void pending.then((url) => {
          if (!url || !img.isConnected || marker?.textContent?.trim() !== rawSrc) {
            return
          }
          img.src = url
        })
      })
  }

  private clearCache(): void {
    for (const url of this.objectUrls) {
      URL.revokeObjectURL(url)
    }
    this.objectUrls.clear()
    this.cache.clear()
  }
}
