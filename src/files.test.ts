import { describe, expect, it, vi } from 'vitest'
import {
  DocumentController,
  type DocumentState,
  type EditorPort,
  type FileGateway,
} from './files'
import type { UnsavedChoice } from './file-state'

interface FakeEditor extends EditorPort {
  setRaw(markdown: string): void
}

function createFakeEditor(initial = '', normalize = (value: string) => value): FakeEditor {
  let value = initial
  return {
    getValue: () => value,
    setValue: (markdown: string) => {
      value = normalize(markdown)
    },
    setRaw: (markdown: string) => {
      value = markdown
    },
  }
}

function setup(options: {
  editor?: FakeEditor
  gateway?: Partial<FileGateway>
  prompt?: UnsavedChoice
} = {}) {
  const editor = options.editor ?? createFakeEditor()
  const gateway: FileGateway = {
    read: vi.fn(async () => ''),
    write: vi.fn(async () => {}),
    chooseFile: vi.fn(async () => null),
    chooseSavePath: vi.fn(async () => null),
    ...options.gateway,
  }
  const promptUnsaved = vi.fn(async () => options.prompt ?? 'cancel')
  const states: DocumentState[] = []
  const onError = vi.fn()
  const onDocumentLoaded = vi.fn<(content: string) => void>()
  const controller = new DocumentController({
    gateway,
    editor,
    promptUnsaved,
    onStateChange: (state) => states.push(state),
    onError,
    onDocumentLoaded,
  })
  return {
    controller,
    editor,
    gateway,
    promptUnsaved,
    states,
    onError,
    onDocumentLoaded,
  }
}

describe('DocumentController', () => {
  it('loading_normalized_content_uses_editor_value_as_baseline', async () => {
    const editor = createFakeEditor('', (value) => value.replace(/\r\n/g, '\n'))
    const gateway = { read: vi.fn(async () => 'line1\r\nline2\r\n') }
    const { controller, states } = setup({ editor, gateway })

    await expect(controller.openPath('C:\\notes\\a.md')).resolves.toBe(true)

    expect(editor.getValue()).toBe('line1\nline2\n')
    expect(controller.isDirty()).toBe(false)
    expect(states.at(-1)).toEqual({ path: 'C:\\notes\\a.md', dirty: false })
  })

  it('typing_marks_dirty_and_emits_state', async () => {
    const { controller, editor, gateway, states } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('a.md')

    editor.setRaw('xy')
    controller.notifyInput()

    expect(controller.isDirty()).toBe(true)
    expect(states.at(-1)).toEqual({ path: 'a.md', dirty: true })
    expect(gateway.write).not.toHaveBeenCalled()
  })

  it('cancel_unsaved_aborts_action', async () => {
    const { controller, editor, gateway, promptUnsaved } = setup({
      gateway: { read: vi.fn(async () => 'x') },
      prompt: 'cancel',
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.openPath('b.md')).resolves.toBe(false)
    await expect(controller.newDocument()).resolves.toBe(false)
    expect(promptUnsaved).toHaveBeenCalledWith('a.md')
    expect(controller.currentPath).toBe('a.md')
    expect(editor.getValue()).toBe('xy')
    expect(gateway.read).not.toHaveBeenCalledWith('b.md')
  })

  it('discard_unsaved_proceeds_to_new_document', async () => {
    const { controller, editor, promptUnsaved } = setup({
      gateway: { read: vi.fn(async () => 'x') },
      prompt: 'discard',
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.newDocument()).resolves.toBe(true)
    expect(promptUnsaved).toHaveBeenCalledWith('a.md')
    expect(controller.currentPath).toBeNull()
    expect(editor.getValue()).toBe('')
    expect(controller.isDirty()).toBe(false)
  })

  it('untitled_save_uses_save_as_and_cancel_aborts', async () => {
    const { controller, editor, gateway, promptUnsaved } = setup({ prompt: 'save' })
    editor.setRaw('draft')
    controller.notifyInput()
    expect(controller.isDirty()).toBe(true)

    await expect(controller.openPath('C:\\notes\\a.md')).resolves.toBe(false)

    expect(promptUnsaved).toHaveBeenCalledWith('未命名')
    expect(gateway.chooseSavePath).toHaveBeenCalledWith('draft.md')
    expect(gateway.write).not.toHaveBeenCalled()
    expect(controller.currentPath).toBeNull()
    expect(editor.getValue()).toBe('draft')
    expect(controller.isDirty()).toBe(true)
  })

  it('save_existing_path_writes_then_opens_target', async () => {
    const read = vi.fn(async (path: string) => (path === 'a.md' ? 'x' : 'y'))
    const { controller, editor, gateway, promptUnsaved } = setup({
      gateway: { read },
      prompt: 'save',
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.openPath('b.md')).resolves.toBe(true)

    expect(promptUnsaved).toHaveBeenCalledWith('a.md')
    expect(gateway.write).toHaveBeenCalledWith('a.md', 'xy')
    expect(gateway.chooseSavePath).not.toHaveBeenCalled()
    expect(controller.currentPath).toBe('b.md')
    expect(editor.getValue()).toBe('y')
  })

  it('save_as_cancel_keeps_state', async () => {
    const { controller, editor, gateway } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.saveAs()).resolves.toBe(false)

    expect(gateway.chooseSavePath).toHaveBeenCalledWith('a.md')
    expect(gateway.write).not.toHaveBeenCalled()
    expect(controller.currentPath).toBe('a.md')
    expect(controller.isDirty()).toBe(true)
  })

  it('write_failure_keeps_document_and_aborts', async () => {
    const { controller, editor, gateway, onError } = setup({
      gateway: {
        read: vi.fn(async () => 'x'),
        write: vi.fn(async () => {
          throw new Error('disk full')
        }),
      },
      prompt: 'save',
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.openPath('b.md')).resolves.toBe(false)

    expect(onError).toHaveBeenCalledWith('保存失败：disk full')
    expect(controller.currentPath).toBe('a.md')
    expect(editor.getValue()).toBe('xy')
    expect(controller.isDirty()).toBe(true)
    expect(gateway.read).not.toHaveBeenCalledWith('b.md')
  })

  it('successful_save_writes_current_value_and_clears_dirty', async () => {
    const { controller, editor, gateway, states } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.save()).resolves.toBe(true)

    expect(gateway.write).toHaveBeenCalledWith('a.md', 'xy')
    expect(controller.isDirty()).toBe(false)
    expect(states.at(-1)).toEqual({ path: 'a.md', dirty: false })
  })

  it('save_as_defaults_to_heading_and_updates_path', async () => {
    const { controller, editor, gateway } = setup({
      gateway: { chooseSavePath: vi.fn(async () => 'C:\\notes\\draft.md') },
    })
    editor.setRaw('# 我的标题\n\n正文内容')
    controller.notifyInput()

    await expect(controller.save()).resolves.toBe(true)

    expect(gateway.chooseSavePath).toHaveBeenCalledWith('我的标题.md')
    expect(gateway.write).toHaveBeenCalledWith(
      'C:\\notes\\draft.md',
      '# 我的标题\n\n正文内容',
    )
    expect(controller.currentPath).toBe('C:\\notes\\draft.md')
    expect(controller.isDirty()).toBe(false)
  })

  it('save_as_falls_back_to_leading_text_for_new_documents', async () => {
    const { controller, editor, gateway } = setup({
      gateway: { chooseSavePath: vi.fn(async () => 'C:\\notes\\draft.md') },
    })
    editor.setRaw('开头几个字就是文件名\n后面的正文')
    controller.notifyInput()

    await expect(controller.save()).resolves.toBe(true)

    expect(gateway.chooseSavePath).toHaveBeenCalledWith(
      '开头几个字就是文件名.md',
    )
  })

  it('persisted_session_uses_saved_content_after_discard_prompt', async () => {
    const { controller, editor } = setup({
      gateway: { read: vi.fn(async () => 'disk') },
      prompt: 'discard',
    })
    await controller.openPath('C:\\notes\\a.md')
    editor.setRaw('unsaved edit')

    await expect(controller.confirmUnsavedChanges()).resolves.toBe(true)

    expect(controller.persistedSession()).toEqual({
      path: 'C:\\notes\\a.md',
      content: 'disk',
      savedContent: 'disk',
    })
  })

  it('persisted_session_contains_saved_edits_after_save_prompt', async () => {
    const { controller, editor, gateway } = setup({
      gateway: { read: vi.fn(async () => 'disk') },
      prompt: 'save',
    })
    await controller.openPath('C:\\notes\\a.md')
    editor.setRaw('saved edit')

    await expect(controller.confirmUnsavedChanges()).resolves.toBe(true)
    expect(gateway.write).toHaveBeenCalledWith('C:\\notes\\a.md', 'saved edit')
    expect(controller.persistedSession()).toEqual({
      path: 'C:\\notes\\a.md',
      content: 'saved edit',
      savedContent: 'saved edit',
    })
  })

  it('restores_the_last_session_content_path_and_clean_state', () => {
    const { controller, editor, states, onDocumentLoaded } = setup()

    controller.restoreSession({
      path: 'C:\\notes\\a.md',
      content: '# 恢复的文档\n',
      savedContent: '# 恢复的文档\n',
    })

    expect(editor.getValue()).toBe('# 恢复的文档\n')
    expect(controller.currentPath).toBe('C:\\notes\\a.md')
    expect(controller.isDirty()).toBe(false)
    expect(states.at(-1)).toEqual({ path: 'C:\\notes\\a.md', dirty: false })
    expect(onDocumentLoaded).toHaveBeenCalledWith('# 恢复的文档\n')
  })

  it('restores_a_clean_untitled_session', () => {
    const { controller, editor } = setup()

    controller.restoreSession({
      path: null,
      content: '草稿内容',
      savedContent: '草稿内容',
    })

    expect(editor.getValue()).toBe('草稿内容')
    expect(controller.currentPath).toBeNull()
    expect(controller.isDirty()).toBe(false)
  })

  it('open_file_cancel_does_not_prompt_unsaved', async () => {
    const { controller, editor, promptUnsaved } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('a.md')
    editor.setRaw('xy')

    await expect(controller.openFile()).resolves.toBe(false)

    expect(promptUnsaved).not.toHaveBeenCalled()
    expect(controller.currentPath).toBe('a.md')
    expect(editor.getValue()).toBe('xy')
  })

  it('open_same_path_is_noop', async () => {
    const read = vi.fn(async () => 'x')
    const { controller, editor, promptUnsaved } = setup({ gateway: { read } })
    await controller.openPath('a.md')
    editor.setRaw('xy')
    read.mockClear()

    await expect(controller.openPath('a.md')).resolves.toBe(true)

    expect(read).not.toHaveBeenCalled()
    expect(promptUnsaved).not.toHaveBeenCalled()
    expect(editor.getValue()).toBe('xy')
  })

  it('notify_input_reuses_provided_content_without_reading_editor', async () => {
    const { controller, editor, states } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('a.md')
    const readSpy = vi.spyOn(editor, 'getValue')
    editor.setRaw('xy')

    controller.notifyInput('xy')

    expect(readSpy).not.toHaveBeenCalled()
    expect(states.at(-1)).toEqual({ path: 'a.md', dirty: true })
  })

  it('load_reports_normalized_content_to_ui_callback', async () => {
    const editor = createFakeEditor('', (value) => value.replace(/\r\n/g, '\n'))
    const { controller, onDocumentLoaded } = setup({
      editor,
      gateway: { read: vi.fn(async () => 'line1\r\nline2\r\n') },
    })

    await controller.openPath('a.md')
    expect(onDocumentLoaded).toHaveBeenLastCalledWith('line1\nline2\n')
    expect(onDocumentLoaded).toHaveBeenCalledTimes(1)

    await controller.newDocument()
    expect(onDocumentLoaded).toHaveBeenLastCalledWith('')
    expect(onDocumentLoaded).toHaveBeenCalledTimes(2)
  })

  it('update_path_retargets_save_and_keeps_dirty_state', async () => {
    const { controller, editor, gateway, states } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('C:\\notes\\a.md')
    editor.setRaw('xy')

    controller.updatePath('C:\\notes\\renamed.md')

    expect(controller.currentPath).toBe('C:\\notes\\renamed.md')
    expect(states.at(-1)).toEqual({ path: 'C:\\notes\\renamed.md', dirty: true })
    await expect(controller.save()).resolves.toBe(true)
    expect(gateway.write).toHaveBeenCalledWith('C:\\notes\\renamed.md', 'xy')
  })

  it('update_path_is_ignored_for_untitled_document', () => {
    const { controller, states } = setup()
    controller.updatePath('C:\\notes\\a.md')
    expect(controller.currentPath).toBeNull()
    expect(states).toHaveLength(0)
  })

  it('detach_path_clears_path_and_keeps_content', async () => {
    const { controller, editor, states } = setup({
      gateway: { read: vi.fn(async () => 'x') },
    })
    await controller.openPath('C:\\notes\\a.md')

    controller.detachPath()

    expect(controller.currentPath).toBeNull()
    expect(editor.getValue()).toBe('x')
    expect(states.at(-1)).toEqual({ path: null, dirty: false })
  })

  it('read_failure_keeps_current_document', async () => {
    const read = vi.fn(async () => 'x')
    const { controller, editor, onError } = setup({
      gateway: {
        read,
        chooseFile: vi.fn(async () => 'missing.md'),
      },
    })
    read.mockRejectedValueOnce(new Error('not found'))

    await expect(controller.openFile()).resolves.toBe(false)

    expect(onError).toHaveBeenCalledWith('打开文件失败：not found')
    expect(controller.currentPath).toBeNull()
    expect(editor.getValue()).toBe('')
  })
})
