export const SESSION_STORAGE_KEY = 'typora-lite:last-session'

export interface LastSession {
  path: string | null
  content: string
  savedContent: string
}

export function loadLastSession(storage?: Storage): LastSession | null {
  try {
    const target = storage ?? window.localStorage
    const raw = target.getItem(SESSION_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object') {
      return null
    }
    const candidate = data as Record<string, unknown>
    if (
      (candidate.path !== null && typeof candidate.path !== 'string') ||
      typeof candidate.content !== 'string' ||
      typeof candidate.savedContent !== 'string'
    ) {
      return null
    }
    return {
      path: candidate.path,
      content: candidate.content,
      savedContent: candidate.savedContent,
    }
  } catch {
    return null
  }
}

export function saveLastSession(
  session: LastSession,
  storage?: Storage,
): void {
  try {
    const target = storage ?? window.localStorage
    target.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
  } catch {
    // localStorage 不可用时忽略
  }
}
