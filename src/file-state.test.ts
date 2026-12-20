import { describe, expect, it } from 'vitest'
import { fileNameFromPath, isDirty, windowTitle } from './file-state'

describe('file-state', () => {
  it('isDirty compares current content with saved baseline', () => {
    expect(isDirty('abc', 'abc')).toBe(false)
    expect(isDirty('# 新标题', '# 旧标题')).toBe(true)
  })

  it('fileNameFromPath supports Windows and POSIX paths', () => {
    expect(fileNameFromPath(null)).toBe('未命名')
    expect(fileNameFromPath('')).toBe('未命名')
    expect(fileNameFromPath('C:\\notes\\日记 2026.md')).toBe('日记 2026.md')
    expect(fileNameFromPath('/home/me/a.md')).toBe('a.md')
  })

  it('windowTitle marks dirty documents with a leading dot', () => {
    expect(windowTitle(null, false)).toBe('未命名 — Typora Lite')
    expect(windowTitle('C:\\notes\\日记.md', true)).toBe('● 日记.md — Typora Lite')
  })
})
