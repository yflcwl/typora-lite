import { describe, expect, it } from 'vitest'
import {
  isPathInside,
  isSamePath,
  parentDirectory,
  pathKey,
  replacePathPrefix,
} from './path-utils'

describe('path utils', () => {
  it('normalizes case, separators and trailing slashes', () => {
    expect(pathKey('C:\\Notes\\A.md')).toBe('c:/notes/a.md')
    expect(pathKey('C:/notes/')).toBe('c:/notes')
    expect(pathKey('/')).toBe('/')
    expect(isSamePath('C:\\Notes\\A.md', 'c:/notes/a.md')).toBe(true)
    expect(isSamePath('C:\\notes\\a.md', 'C:\\notes\\b.md')).toBe(false)
  })

  it('computes parent directories for files, folders and roots', () => {
    expect(parentDirectory('C:\\notes\\a.md')).toBe('C:\\notes')
    expect(parentDirectory('C:\\notes\\folder\\')).toBe('C:\\notes')
    expect(parentDirectory('C:\\a.md')).toBe('C:\\')
    expect(parentDirectory('C:\\')).toBeNull()
    expect(parentDirectory('/')).toBeNull()
  })

  it('checks path containment case-insensitively', () => {
    expect(isPathInside('C:\\notes\\sub\\a.md', 'C:\\notes')).toBe(true)
    expect(isPathInside('C:\\notes\\sub', 'C:\\NOTES')).toBe(true)
    expect(isPathInside('C:\\notes2\\a.md', 'C:\\notes')).toBe(false)
    expect(isPathInside('C:\\notes', 'C:\\notes')).toBe(false)
    expect(isPathInside('/a/b', '/')).toBe(true)
  })

  it('replaces prefixes for moved files and folders', () => {
    expect(replacePathPrefix('C:\\notes\\a.md', 'C:\\notes\\a.md', 'C:\\notes\\b.md')).toBe(
      'C:\\notes\\b.md',
    )
    expect(replacePathPrefix('C:\\notes\\sub\\a.md', 'C:\\notes\\sub', 'C:\\archive\\sub')).toBe(
      'C:\\archive\\sub\\a.md',
    )
    expect(replacePathPrefix('C:\\NOTES\\sub\\a.md', 'c:\\notes\\sub', 'C:\\new')).toBe(
      'C:\\new\\a.md',
    )
    expect(replacePathPrefix('C:\\other\\a.md', 'C:\\notes', 'C:\\new')).toBeNull()
  })
})
