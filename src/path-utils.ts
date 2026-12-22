export function pathKey(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return normalized === '' ? '/' : normalized.toLowerCase()
}

export function parentDirectory(path: string): string | null {
  const trimmed = path.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  if (index < 0) {
    return null
  }
  if (index === 0) {
    return trimmed.slice(0, 1)
  }
  const head = trimmed.slice(0, index)
  if (/^[A-Za-z]:$/.test(head)) {
    return trimmed.slice(0, index + 1)
  }
  return head
}

export function isSamePath(left: string, right: string): boolean {
  return pathKey(left) === pathKey(right)
}

export function isPathInside(child: string, parent: string): boolean {
  const childKey = pathKey(child)
  const parentKey = pathKey(parent)
  if (childKey === parentKey) {
    return false
  }
  if (parentKey === '/') {
    return childKey.startsWith('/')
  }
  return childKey.startsWith(`${parentKey}/`)
}

export function replacePathPrefix(
  path: string,
  oldPrefix: string,
  newPrefix: string,
): string | null {
  if (!isSamePath(path, oldPrefix) && !isPathInside(path, oldPrefix)) {
    return null
  }
  const normalizedPath = path.replace(/\\/g, '/')
  const normalizedPrefix = oldPrefix.replace(/\\/g, '/').replace(/\/+$/, '')
  const suffix = normalizedPath.slice(normalizedPrefix.length)
  const base = newPrefix.replace(/[\\/]+$/, '')
  const separator = newPrefix.includes('\\') ? '\\' : '/'
  const parts = suffix.split('/').filter(Boolean)
  return parts.length === 0 ? newPrefix : `${base}${separator}${parts.join(separator)}`
}
