// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  SESSION_STORAGE_KEY,
  loadLastSession,
  saveLastSession,
} from './session'

describe('last session storage', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('saves and loads the last document session', () => {
    saveLastSession({
      path: 'D:\\notes\\a.md',
      content: '# 标题\n\n正文',
      savedContent: '# 标题\n\n正文',
    })

    expect(loadLastSession()).toEqual({
      path: 'D:\\notes\\a.md',
      content: '# 标题\n\n正文',
      savedContent: '# 标题\n\n正文',
    })
  })

  it('stores untitled documents with a null path', () => {
    saveLastSession({
      path: null,
      content: '未保存草稿',
      savedContent: '未保存草稿',
    })

    expect(loadLastSession()?.path).toBeNull()
    expect(loadLastSession()?.content).toBe('未保存草稿')
  })

  it('returns null for missing, malformed, or invalid data', () => {
    expect(loadLastSession()).toBeNull()

    localStorage.setItem(SESSION_STORAGE_KEY, '{bad json')
    expect(loadLastSession()).toBeNull()

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ path: 123, content: 'x', savedContent: 'x' }),
    )
    expect(loadLastSession()).toBeNull()

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ path: null, content: 'x' }),
    )
    expect(loadLastSession()).toBeNull()
  })
})
