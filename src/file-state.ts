export type UnsavedChoice = 'save' | 'discard' | 'cancel'

export function isDirty(content: string, savedContent: string): boolean {
  return content !== savedContent
}

export function fileNameFromPath(path: string | null): string {
  if (!path) {
    return '未命名'
  }
  const trimmed = path.replace(/[\\/]+$/, '')
  if (!trimmed) {
    return '未命名'
  }
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] || '未命名'
}

export function windowTitle(path: string | null, dirty: boolean): string {
  return `${dirty ? '● ' : ''}${fileNameFromPath(path)} — Typora Lite`
}
