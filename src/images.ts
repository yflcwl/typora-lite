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
  const prevent = (event: Event): void => {
    event.preventDefault()
  }
  target.addEventListener('dragover', prevent)
  target.addEventListener('drop', prevent)
  return () => {
    target.removeEventListener('dragover', prevent)
    target.removeEventListener('drop', prevent)
  }
}
