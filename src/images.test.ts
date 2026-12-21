// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ImageSupport,
  buildImageMarkdown,
  imageMimeType,
  installDropGuard,
  isLocalImageSrc,
  isSupportedImageFileName,
  type EditorSelectionSnapshot,
  type ImageSupportOptions,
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
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    const outsideDrop = new Event('drop', { bubbles: true, cancelable: true })
    outside.dispatchEvent(outsideDrop)
    expect(outsideDrop.defaultPrevented).toBe(true)
    dispose()
    const after = new Event('drop', { bubbles: true, cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
    outside.remove()
  })

  it('allows_drop_inside_editor_for_internal_text_drag', () => {
    document.body.innerHTML =
      '<div class="vditor-ir"><pre class="vditor-reset"><p><span id="target">文字</span></p></pre></div>'
    const target = document.getElementById('target') as HTMLElement
    const dispose = installDropGuard(window)
    try {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    } finally {
      dispose()
    }
  })
})

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function mountEditorImage(markerSrc: string, imgSrc = markerSrc): void {
  document.body.innerHTML = `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">
    <p><span class="vditor-ir__node" data-type="img">
      <span class="vditor-ir__marker--link">${markerSrc}</span>
      <img src="${imgSrc}">
    </span></p></pre></div></div>`
}

function mockOptions(
  overrides: {
    readImage?: ImageSupportOptions['gateway']['readImage']
    saveImage?: ImageSupportOptions['gateway']['saveImage']
    getDocumentPath?: ImageSupportOptions['getDocumentPath']
    ensureDocumentPath?: ImageSupportOptions['ensureDocumentPath']
    captureSelection?: ImageSupportOptions['captureSelection']
    insertMarkdownAt?: ImageSupportOptions['insertMarkdownAt']
    onError?: ImageSupportOptions['onError']
  } = {},
): ImageSupportOptions {
  return {
    container: document.getElementById('editor') as HTMLElement,
    gateway: {
      readImage: overrides.readImage ?? vi.fn(),
      saveImage: overrides.saveImage ?? vi.fn(),
    },
    getDocumentPath: overrides.getDocumentPath ?? (() => 'C:\\docs\\Doc.md'),
    ensureDocumentPath:
      overrides.ensureDocumentPath ?? (async () => 'C:\\docs\\Doc.md'),
    captureSelection:
      overrides.captureSelection ??
      (() => ({ mode: 'ir', range: null, start: 0, end: 0 })),
    insertMarkdownAt: overrides.insertMarkdownAt ?? vi.fn(),
    onError: overrides.onError ?? vi.fn(),
  }
}

const selection: EditorSelectionSnapshot = {
  mode: 'ir',
  range: null,
  start: 0,
  end: 0,
}

const fakePng = {
  name: 'Screenshot (1).png',
  arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
} as File

describe('ImageSupport', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('loads_local_markdown_images_as_blob_urls_and_caches_reads', async () => {
    mountEditorImage('./Doc.assets/a.png')
    const readImage = vi.fn().mockResolvedValue(new Uint8Array([1, 2]).buffer)
    const createUrl = vi.fn(() => 'blob:mock-1')
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: vi.fn() })
    const support = new ImageSupport(mockOptions({ readImage }))
    support.start()
    await flushPromises()

    const img = document.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('blob:mock-1')
    expect(readImage).toHaveBeenCalledWith('C:\\docs\\Doc.md', './Doc.assets/a.png')
    expect(createUrl).toHaveBeenCalledTimes(1)

    document.querySelector('.vditor-reset')!.appendChild(document.createElement('p'))
    await flushPromises()
    expect(readImage).toHaveBeenCalledTimes(1)
    support.dispose()
  })

  it('skips_remote_images_and_keeps_failed_images_unchanged', async () => {
    document.body.innerHTML = `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">
      <p><span class="vditor-ir__node" data-type="img">
        <span class="vditor-ir__marker--link">https://example.com/a.png</span>
        <img src="https://example.com/a.png">
      </span></p>
      <p><span class="vditor-ir__node" data-type="img">
        <span class="vditor-ir__marker--link">./missing.png</span>
        <img src="./missing.png">
      </span></p>
    </pre></div></div>`
    const readImage = vi.fn().mockRejectedValue(new Error('missing'))
    const onError = vi.fn()
    const support = new ImageSupport(mockOptions({ readImage, onError }))
    support.start()
    await flushPromises()

    expect(readImage).toHaveBeenCalledTimes(1)
    expect(readImage).toHaveBeenCalledWith('C:\\docs\\Doc.md', './missing.png')
    const images = document.querySelectorAll('img')
    expect(images[0].getAttribute('src')).toBe('https://example.com/a.png')
    expect(images[1].getAttribute('src')).toBe('./missing.png')
    expect(onError).not.toHaveBeenCalled()
    support.dispose()
  })

  it('reapplies_blob_url_after_rerender_and_revokes_on_document_change', async () => {
    mountEditorImage('./Doc.assets/a.png')
    const readImage = vi.fn().mockResolvedValue(new Uint8Array([1]).buffer)
    const createUrl = vi
      .fn()
      .mockReturnValueOnce('blob:mock-1')
      .mockReturnValue('blob:mock-2')
    const revokeUrl = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: revokeUrl })
    const support = new ImageSupport(mockOptions({ readImage }))
    support.start()
    await flushPromises()
    expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:mock-1')

    const reset = document.querySelector('.vditor-reset') as HTMLElement
    reset.innerHTML = `<p><span class="vditor-ir__node" data-type="img">
      <span class="vditor-ir__marker--link">./Doc.assets/a.png</span>
      <img src="./Doc.assets/a.png">
    </span></p>`
    await flushPromises()
    expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:mock-1')
    expect(readImage).toHaveBeenCalledTimes(1)

    support.setDocumentPath('C:\\docs\\Other.md')
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock-1')
    await flushPromises()
    expect(readImage).toHaveBeenCalledTimes(2)
    expect(readImage).toHaveBeenLastCalledWith('C:\\docs\\Other.md', './Doc.assets/a.png')
    expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:mock-2')
    support.dispose()
  })

  it('dispose_revokes_blob_urls', async () => {
    mountEditorImage('./Doc.assets/a.png')
    const createUrl = vi.fn(() => 'blob:mock-1')
    const revokeUrl = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: revokeUrl })
    const support = new ImageSupport(
      mockOptions({ readImage: vi.fn().mockResolvedValue(new Uint8Array([1]).buffer) }),
    )
    support.start()
    await flushPromises()
    support.dispose()
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock-1')
  })

  it('imports_image_files_after_ensuring_saved_document', async () => {
    mountEditorImage('./a.png')
    const saveImage = vi.fn().mockResolvedValue('./Doc.assets/Screenshot__1_.png')
    const insertMarkdownAt = vi.fn()
    const captureSelection = vi.fn(() => selection)
    const support = new ImageSupport(
      mockOptions({ saveImage, insertMarkdownAt, captureSelection }),
    )
    await support.importFiles([fakePng])

    expect(saveImage).toHaveBeenCalledWith(
      'C:\\docs\\Doc.md',
      'Screenshot (1).png',
      new Uint8Array([1, 2, 3]),
    )
    expect(insertMarkdownAt).toHaveBeenCalledWith(
      '![Screenshot__1_](./Doc.assets/Screenshot__1_.png)',
      selection,
    )
  })

  it('aborts_import_when_unsaved_document_save_is_cancelled', async () => {
    mountEditorImage('./a.png')
    const saveImage = vi.fn()
    const insertMarkdownAt = vi.fn()
    const ensureDocumentPath = vi.fn().mockResolvedValue(null)
    const support = new ImageSupport(
      mockOptions({
        getDocumentPath: () => null,
        ensureDocumentPath,
        saveImage,
        insertMarkdownAt,
      }),
    )
    await support.importFiles([fakePng])

    expect(ensureDocumentPath).toHaveBeenCalledTimes(1)
    expect(saveImage).not.toHaveBeenCalled()
    expect(insertMarkdownAt).not.toHaveBeenCalled()
  })

  it('reports_save_errors_and_skips_insert_when_no_image_succeeds', async () => {
    mountEditorImage('./a.png')
    const saveImage = vi.fn().mockRejectedValue(new Error('磁盘已满'))
    const insertMarkdownAt = vi.fn()
    const onError = vi.fn()
    const support = new ImageSupport(
      mockOptions({ saveImage, insertMarkdownAt, onError }),
    )
    await support.importFiles([fakePng])

    expect(onError).toHaveBeenCalledWith('图片保存失败：磁盘已满')
    expect(insertMarkdownAt).not.toHaveBeenCalled()
  })

  it('uses_preselected_selection_for_menu_file_picker', async () => {
    mountEditorImage('./a.png')
    const preset: EditorSelectionSnapshot = { mode: 'ir', range: null, start: 2, end: 2 }
    const captureSelection = vi.fn(() => selection)
    const insertMarkdownAt = vi.fn()
    const saveImage = vi.fn().mockResolvedValue('./Doc.assets/Screenshot__1_.png')
    const support = new ImageSupport(
      mockOptions({ saveImage, insertMarkdownAt, captureSelection }),
    )
    await support.importFiles([fakePng], preset)

    expect(captureSelection).not.toHaveBeenCalled()
    expect(insertMarkdownAt).toHaveBeenCalledWith(
      '![Screenshot__1_](./Doc.assets/Screenshot__1_.png)',
      preset,
    )
  })
})
