// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  buildImageMarkdown,
  imageMimeType,
  installDropGuard,
  isLocalImageSrc,
  isSupportedImageFileName,
} from './images'

describe('image helpers', () => {
  it('maps_supported_extensions_to_mime_types', () => {
    expect(imageMimeType('./a.PNG')).toBe('image/png')
    expect(imageMimeType('./a.jpg')).toBe('image/jpeg')
    expect(imageMimeType('./a.jpeg')).toBe('image/jpeg')
    expect(imageMimeType('./a.gif')).toBe('image/gif')
    expect(imageMimeType('./a.webp')).toBe('image/webp')
    expect(imageMimeType('./a.bmp')).toBe('image/bmp')
    expect(imageMimeType('./a.svg')).toBe('image/svg+xml')
    expect(imageMimeType('./a.ico')).toBe('image/x-icon')
  })

  it('detects_local_image_sources', () => {
    expect(isLocalImageSrc('./a.png')).toBe(true)
    expect(isLocalImageSrc('assets/a.png')).toBe(true)
    expect(isLocalImageSrc('C:\\docs\\a.png')).toBe(true)
    expect(isLocalImageSrc('/tmp/a.png')).toBe(true)
    for (const src of [
      '',
      'http://x/a.png',
      'https://x/a.png',
      'data:image/png;base64,AA',
      'blob:http://x/1',
    ]) {
      expect(isLocalImageSrc(src)).toBe(false)
    }
  })

  it('checks_supported_image_file_names', () => {
    expect(isSupportedImageFileName('a.PNG')).toBe(true)
    expect(isSupportedImageFileName('Screenshot (1).png')).toBe(true)
    expect(isSupportedImageFileName('a.txt')).toBe(false)
    expect(isSupportedImageFileName('noext')).toBe(false)
  })

  it('builds_markdown_with_escaped_alt_and_relative_path', () => {
    expect(buildImageMarkdown('./Doc.assets/Screenshot__1_.png')).toBe(
      '![Screenshot__1_](./Doc.assets/Screenshot__1_.png)',
    )
    expect(buildImageMarkdown('./Doc.assets/a[b].png')).toBe(
      '![a\\[b\\]](./Doc.assets/a[b].png)',
    )
  })

  it('installs_global_dragover_and_drop_guard', () => {
    const dispose = installDropGuard(window)
    const over = new Event('dragover', { bubbles: true, cancelable: true })
    window.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    window.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
    dispose()
    const after = new Event('drop', { bubbles: true, cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
