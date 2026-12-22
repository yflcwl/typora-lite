// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileTree, type DirEntry, type FileTreeOptions } from './tree'

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

const ROOT = 'C:\\notes'
const SUB = 'C:\\notes\\sub'

const rootEntries: DirEntry[] = [
  { name: 'sub', path: SUB, isDir: true },
  { name: 'a.md', path: 'C:\\notes\\a.md', isDir: false },
]
const subEntries: DirEntry[] = [
  { name: 'b.md', path: 'C:\\notes\\sub\\b.md', isDir: false },
]

function setup(
  overrides: Partial<FileTreeOptions> = {},
  initial: { root?: DirEntry[]; sub?: DirEntry[] } = {},
) {
  document.body.innerHTML = '<div id="tree"></div>'
  const rootEl = document.getElementById('tree') as HTMLElement
  const dirs = new Map<string, DirEntry[]>([
    [ROOT, initial.root ?? rootEntries.map((entry) => ({ ...entry }))],
    [SUB, initial.sub ?? subEntries.map((entry) => ({ ...entry }))],
  ])
  const listDirectory = vi.fn(async (path: string) => {
    const entries = dirs.get(path)
    if (!entries) {
      throw new Error('目录不存在')
    }
    return entries
  })
  const onSelectFile = vi.fn()
  const onError = vi.fn()
  const tree = new FileTree(rootEl, {
    listDirectory,
    onSelectFile,
    onError,
    ...overrides,
  })
  trees.push(tree)
  return { rootEl, tree, dirs, listDirectory, onSelectFile, onError }
}

function openMenu(target: Element) {
  target.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 20,
    }),
  )
  return document.querySelector('.tree-context-menu') as HTMLElement | null
}

function menuAction(action: string): HTMLButtonElement {
  const button = document.querySelector(
    `.tree-context-menu [data-action="${action}"]`,
  ) as HTMLButtonElement | null
  if (!button) {
    throw new Error(`Missing menu action ${action}`)
  }
  return button
}

function dragEvent(type: string, dataTransfer?: unknown): Event {
  const event = new Event(type, { bubbles: true, cancelable: true })
  if (dataTransfer) {
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  }
  return event
}

function fakeDataTransfer() {
  return {
    effectAllowed: '',
    dropEffect: '',
    setData: vi.fn(),
  }
}

const trees: FileTree[] = []

describe('FileTree', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    trees.splice(0).forEach((tree) => tree.dispose())
    document.querySelectorAll('.tree-context-menu').forEach((menu) => menu.remove())
    vi.useRealTimers()
  })

  it('keeps_the_previous_root_when_a_new_root_fails_to_load', async () => {
    const { rootEl, tree, onError } = setup()
    await tree.setRoot(ROOT)
    expect(rootEl.textContent).toContain('a.md')

    const ok = await tree.setRoot('C:\\missing')

    expect(ok).toBe(false)
    expect(onError).toHaveBeenCalledWith('目录不存在')
    expect(rootEl.textContent).toContain('a.md')
    expect(rootEl.querySelector('.tree-file')?.getAttribute('data-path')).toBe('C:\\notes\\a.md')
  })

  it('renders_root_entries_without_empty_hint', async () => {
    const { rootEl, tree, listDirectory } = setup()

    await tree.setRoot(null)
    expect(rootEl.textContent).toBe('')
    expect(listDirectory).not.toHaveBeenCalled()

    await tree.setRoot(ROOT)
    expect(rootEl.querySelectorAll('.tree-dir').length).toBe(1)
    expect(rootEl.querySelectorAll('.tree-file').length).toBe(1)
    expect(rootEl.textContent).toContain('sub')
    expect(rootEl.textContent).toContain('a.md')
  })

  it('clicking_directory_loads_children_lazily_and_toggles', async () => {
    const { rootEl, tree, listDirectory } = setup()
    await tree.setRoot(ROOT)
    expect(listDirectory).toHaveBeenCalledTimes(1)

    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await flush()

    expect(listDirectory).toHaveBeenCalledTimes(2)
    expect(listDirectory).toHaveBeenLastCalledWith(SUB)
    const children = rootEl.querySelector('.tree-children') as HTMLElement
    expect(children.hidden).toBe(false)
    expect(children.textContent).toContain('b.md')

    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await flush()

    expect(listDirectory).toHaveBeenCalledTimes(2)
    expect((rootEl.querySelector('.tree-children') as HTMLElement).hidden).toBe(true)
  })

  it('clicking_file_calls_on_select', async () => {
    const { rootEl, tree, onSelectFile } = setup()
    await tree.setRoot(ROOT)

    const fileButton = rootEl.querySelector('.tree-file') as HTMLButtonElement
    fileButton.click()

    expect(onSelectFile).toHaveBeenCalledWith('C:\\notes\\a.md')
  })

  it('set_active_matches_windows_path_with_spaces_and_chinese', async () => {
    const entries: DirEntry[] = [
      { name: 'a.md', path: 'C:\\notes\\我的 日记\\a.md', isDir: false },
      { name: 'b.md', path: 'C:\\notes\\b.md', isDir: false },
    ]
    const { rootEl, tree } = setup({}, { root: entries })
    await tree.setRoot(ROOT)

    tree.setActive('C:\\notes\\我的 日记\\a.md')

    const files = Array.from(rootEl.querySelectorAll<HTMLButtonElement>('.tree-file'))
    const active = files.filter((button) => button.classList.contains('active'))
    expect(active.length).toBe(1)
    expect(active[0].dataset.path).toBe('C:\\notes\\我的 日记\\a.md')

    tree.setActive('C:\\notes\\b.md')
    const nextActive = files.filter((button) => button.classList.contains('active'))
    expect(nextActive.length).toBe(1)
    expect(nextActive[0].dataset.path).toBe('C:\\notes\\b.md')

    tree.setActive(null)
    expect(rootEl.querySelectorAll('.tree-file.active').length).toBe(0)
  })

  it('set_active_matches_path_case_insensitively', async () => {
    const { rootEl, tree } = setup({}, { root: [{ name: 'a.md', path: 'C:\\notes\\A.md', isDir: false }] })
    await tree.setRoot(ROOT)
    tree.setActive('c:/NOTES/a.md')
    expect(rootEl.querySelectorAll('.tree-file.active').length).toBe(1)
  })

  it('refresh_reloads_root_and_errors_call_on_error', async () => {
    const { tree, listDirectory, onError } = setup()
    await tree.setRoot(ROOT)
    expect(listDirectory).toHaveBeenCalledTimes(1)

    await tree.refresh()
    expect(listDirectory).toHaveBeenCalledTimes(2)

    listDirectory.mockRejectedValueOnce(new Error('permission denied'))
    await expect(tree.refresh()).resolves.toBeUndefined()
    expect(onError).toHaveBeenCalledWith('permission denied')
  })

  it('refresh_reloads_expanded_directories_and_keeps_them_open', async () => {
    const { rootEl, tree, dirs, listDirectory } = setup()
    await tree.setRoot(ROOT)
    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await flush()
    expect(listDirectory).toHaveBeenCalledTimes(2)

    dirs.set(SUB, [
      ...subEntries,
      { name: 'c.md', path: 'C:\\notes\\sub\\c.md', isDir: false },
    ])
    await tree.refresh()

    expect(listDirectory).toHaveBeenCalledTimes(4)
    const children = rootEl.querySelector('.tree-children') as HTMLElement
    expect(children.hidden).toBe(false)
    expect(children.textContent).toContain('c.md')
  })

  it('context_menu_shows_actions_for_file_directory_and_root', async () => {
    const { rootEl, tree } = setup()
    await tree.setRoot(ROOT)

    let menu = openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    expect(
      Array.from(menu?.querySelectorAll('.tree-context-item') ?? []).map((el) => el.textContent),
    ).toEqual(['重命名', '删除'])
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(document.querySelector('.tree-context-menu')).toBeNull()

    menu = openMenu(rootEl.querySelector('.tree-dir') as HTMLElement)
    expect(
      Array.from(menu?.querySelectorAll('.tree-context-item') ?? []).map((el) => el.textContent),
    ).toEqual(['新建目录', '重命名', '删除'])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.tree-context-menu')).toBeNull()

    menu = openMenu(rootEl)
    expect(
      Array.from(menu?.querySelectorAll('.tree-context-item') ?? []).map((el) => el.textContent),
    ).toEqual(['新建目录'])
  })

  it('rename_commits_on_enter_and_refreshes_tree', async () => {
    const { rootEl, tree, dirs } = setup({
      onRename: vi.fn(async (path: string, newName: string) => {
        const nextPath = path.replace(/[^\\/]+$/, newName.endsWith('.md') ? newName : `${newName}.md`)
        dirs.set(ROOT, [
          ...rootEntries.filter((entry) => entry.path !== path),
          { name: newName.endsWith('.md') ? newName : `${newName}.md`, path: nextPath, isDir: false },
        ])
        return nextPath
      }),
    })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    expect(input).not.toBeNull()
    expect(input.value).toBe('a.md')
    input.value = 'b'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flush()

    expect(rootEl.querySelector('.tree-input')).toBeNull()
    expect(rootEl.textContent).toContain('b.md')
    expect(rootEl.textContent).not.toContain('a.md')
  })

  it('rename_cancels_on_escape_and_keeps_input_on_error', async () => {
    const onRename = vi.fn(async () => {
      throw new Error('目标已存在同名文件或目录')
    })
    const { rootEl, tree, onError } = setup({ onRename })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    let input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.value = 'changed'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onRename).not.toHaveBeenCalled()
    expect(rootEl.querySelector('.tree-input')).toBeNull()
    expect(rootEl.textContent).toContain('a.md')

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.value = 'b'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flush()

    expect(onRename).toHaveBeenCalledWith('C:\\notes\\a.md', 'b')
    expect(onError).toHaveBeenCalledWith('目标已存在同名文件或目录')
    expect(rootEl.querySelector('.tree-input')).not.toBeNull()
    expect((rootEl.querySelector('.tree-input') as HTMLInputElement).value).toBe('b')
  })

  it('rename_blur_commits_changed_value_and_cancels_unchanged', async () => {
    const onRename = vi.fn(async (path: string, newName: string) =>
      path.replace('a.md', newName),
    )
    const { rootEl, tree } = setup({
      onRename: async (path, newName) => {
        const result = await onRename(path, newName)
        return result
      },
    })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    const unchanged = rootEl.querySelector('.tree-input') as HTMLInputElement
    unchanged.dispatchEvent(new Event('blur'))
    await flush()
    expect(onRename).not.toHaveBeenCalled()
    expect(rootEl.querySelector('.tree-input')).toBeNull()

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    const changed = rootEl.querySelector('.tree-input') as HTMLInputElement
    changed.value = 'c.md'
    changed.dispatchEvent(new Event('blur'))
    await flush()
    expect(onRename).toHaveBeenCalledWith('C:\\notes\\a.md', 'c.md')
  })

  it('delete_asks_confirmation_then_calls_on_delete', async () => {
    const confirmDelete = vi.fn(async () => true)
    const { rootEl, tree, dirs } = setup({
      confirmDelete,
      onDelete: vi.fn(async (path: string) => {
        dirs.set(ROOT, rootEntries.filter((entry) => entry.path !== path))
      }),
    })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('delete').click()
    await flush()

    expect(confirmDelete).toHaveBeenCalledWith(expect.objectContaining({ path: 'C:\\notes\\a.md' }))
    expect(rootEl.textContent).not.toContain('a.md')
  })

  it('delete_cancelled_does_not_call_on_delete', async () => {
    const onDelete = vi.fn(async () => {})
    const { rootEl, tree } = setup({
      confirmDelete: vi.fn(async () => false),
      onDelete,
    })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('delete').click()
    await flush()

    expect(onDelete).not.toHaveBeenCalled()
    expect(rootEl.textContent).toContain('a.md')
  })

  it('creates_directory_from_root_and_keeps_input_on_error', async () => {
    const onCreateDirectory = vi.fn(async (parent: string, name: string) => {
      const newPath = `${parent}\\${name}`
      dirs.set(ROOT, [...rootEntries, { name, path: newPath, isDir: true }])
      return newPath
    })
    const { rootEl, tree, dirs, onError } = setup({ onCreateDirectory })
    await tree.setRoot(ROOT)

    await tree.startNewDirectory()
    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    expect(input).not.toBeNull()
    input.value = '新目录'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flush()

    expect(onCreateDirectory).toHaveBeenCalledWith(ROOT, '新目录')
    expect(rootEl.querySelector('.tree-input')).toBeNull()
    expect(rootEl.textContent).toContain('新目录')
    expect(onError).not.toHaveBeenCalled()
  })

  it('new_directory_failure_keeps_input_and_reports_error', async () => {
    const { rootEl, tree, onError } = setup({
      onCreateDirectory: vi.fn(async () => {
        throw new Error('目标位置已存在同名文件或目录')
      }),
    })
    await tree.setRoot(ROOT)

    await tree.startNewDirectory()
    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.value = 'sub'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flush()

    expect(onError).toHaveBeenCalledWith('目标位置已存在同名文件或目录')
    expect(rootEl.querySelector('.tree-input')).not.toBeNull()
  })

  it('directory_context_menu_creates_directory_inside_that_directory', async () => {
    const onCreateDirectory = vi.fn(async (parent: string, name: string) => `${parent}\\${name}`)
    const { rootEl, tree } = setup({ onCreateDirectory })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-dir') as HTMLElement)
    menuAction('new-dir').click()
    await flush()

    const children = rootEl.querySelector('.tree-children') as HTMLElement
    const input = children.querySelector('.tree-input') as HTMLInputElement
    expect(input).not.toBeNull()
    input.value = 'nested'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flush()
    expect(onCreateDirectory).toHaveBeenCalledWith(SUB, 'nested')
  })

  it('drops_file_onto_directory_and_root_drop_area', async () => {
    const onMove = vi.fn(async (source: string, targetDir: string) => {
      const name = source.split('\\').pop() as string
      const nextPath = `${targetDir}\\${name}`
      dirs.set(ROOT, rootEntries.filter((entry) => entry.path !== source))
      dirs.set(targetDir, [...(dirs.get(targetDir) ?? []), { name, path: nextPath, isDir: false }])
      return nextPath
    })
    const { rootEl, tree, dirs } = setup({ onMove })
    await tree.setRoot(ROOT)

    const dt = fakeDataTransfer()
    const fileButton = rootEl.querySelector('.tree-file') as HTMLButtonElement
    fileButton.dispatchEvent(dragEvent('dragstart', dt))
    expect(dt.setData).toHaveBeenCalledWith('application/x-typora-lite-path', 'C:\\notes\\a.md')

    const dirButton = rootEl.querySelector('.tree-dir') as HTMLButtonElement
    const over = dragEvent('dragover', dt)
    dirButton.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    expect((dirButton.parentElement as HTMLElement).classList.contains('drop-target')).toBe(true)
    dirButton.dispatchEvent(dragEvent('drop', dt))
    await flush()

    expect(onMove).toHaveBeenCalledWith('C:\\notes\\a.md', SUB)
    expect(rootEl.textContent).toContain('a.md')
    expect(
      rootEl.querySelector('.tree-file[data-path="C:\\\\notes\\\\sub\\\\a.md"]'),
    ).not.toBeNull()
    expect(dirs.get(SUB)?.some((entry) => entry.path === 'C:\\notes\\sub\\a.md')).toBe(true)
  })

  it('rejects_dropping_directory_onto_itself_and_its_child', async () => {
    const onMove = vi.fn(async (source: string) => source)
    const { rootEl, tree } = setup({ onMove })
    await tree.setRoot(ROOT)

    const dt = fakeDataTransfer()
    const dirButton = rootEl.querySelector('.tree-dir') as HTMLButtonElement
    dirButton.dispatchEvent(dragEvent('dragstart', dt))
    const over = dragEvent('dragover', dt)
    dirButton.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(false)
    dirButton.dispatchEvent(dragEvent('drop', dt))
    await flush()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('rejects_invalid_nested_drops_without_bubbling_to_root', async () => {
    const onMove = vi.fn(async (source: string) => source)
    const parentPath = 'C:\\notes\\parent'
    const childPath = 'C:\\notes\\parent\\child'
    const { rootEl, tree, dirs } = setup(
      { onMove },
      { root: [{ name: 'parent', path: parentPath, isDir: true }] },
    )
    dirs.set(parentPath, [{ name: 'child', path: childPath, isDir: true }])
    dirs.set(childPath, [])
    await tree.setRoot(ROOT)
    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await flush()

    const parentButton = rootEl.querySelector(
      '.tree-dir[data-path="C:\\\\notes\\\\parent"]',
    ) as HTMLButtonElement
    const childButton = rootEl.querySelector(
      '.tree-dir[data-path="C:\\\\notes\\\\parent\\\\child"]',
    ) as HTMLButtonElement
    expect(parentButton).not.toBeNull()
    expect(childButton).not.toBeNull()

    const dt = fakeDataTransfer()
    childButton.dispatchEvent(dragEvent('dragstart', dt))
    const overSelf = dragEvent('dragover', dt)
    childButton.dispatchEvent(overSelf)
    expect(overSelf.defaultPrevented).toBe(false)
    childButton.dispatchEvent(dragEvent('drop', dt))
    await flush()
    expect(onMove).not.toHaveBeenCalled()

    const dt2 = fakeDataTransfer()
    childButton.dispatchEvent(dragEvent('dragstart', dt2))
    const overParent = dragEvent('dragover', dt2)
    parentButton.dispatchEvent(overParent)
    expect(overParent.defaultPrevented).toBe(false)
    parentButton.dispatchEvent(dragEvent('drop', dt2))
    await flush()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('ignores_ime_enter_when_renaming', async () => {
    const onRename = vi.fn(async (path: string, name: string) => path.replace('a.md', name))
    const { rootEl, tree } = setup({ onRename })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.value = 'b.md'
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    input.dispatchEvent(event)
    await flush()

    expect(onRename).not.toHaveBeenCalled()
    expect(rootEl.querySelector('.tree-input')).not.toBeNull()
  })

  it('blur_submit_does_not_clear_a_newer_edit_session', async () => {
    let resolveRename!: (value: string) => void
    const onRename = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveRename = resolve
        }),
    )
    const { rootEl, tree } = setup({ onRename })
    await tree.setRoot(ROOT)

    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    menuAction('rename').click()
    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.value = 'b.md'
    input.dispatchEvent(new Event('blur'))
    await tree.startNewDirectory()
    const newInput = rootEl.querySelector('.tree-input') as HTMLInputElement
    newInput.value = '新目录'

    resolveRename('C:\\notes\\b.md')
    await flush()

    const remaining = rootEl.querySelector('.tree-input') as HTMLInputElement | null
    expect(remaining).not.toBeNull()
    expect(remaining?.value).toBe('新目录')
  })

  it('dispose_discards_in_flight_refresh_results', async () => {
    let resolveList!: (entries: DirEntry[]) => void
    const { rootEl, tree, listDirectory } = setup()
    await tree.setRoot(ROOT)
    listDirectory.mockImplementationOnce(
      () =>
        new Promise<DirEntry[]>((resolve) => {
          resolveList = resolve
        }),
    )

    const pending = tree.refresh()
    tree.dispose()
    resolveList(rootEntries)
    await pending

    expect(rootEl.childNodes.length).toBe(0)
  })

  it('drops_nested_file_onto_root_area', async () => {
    const onMove = vi.fn(async (source: string, targetDir: string) => {
      const name = source.split('\\').pop() as string
      const nextPath = `${targetDir}\\${name}`
      dirs.set(SUB, [])
      dirs.set(ROOT, [...(dirs.get(ROOT) ?? []), { name, path: nextPath, isDir: false }])
      return nextPath
    })
    const { rootEl, tree, dirs } = setup({ onMove })
    await tree.setRoot(ROOT)
    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await flush()

    const dt = fakeDataTransfer()
    const nestedButton = rootEl.querySelector('.tree-children .tree-file') as HTMLButtonElement
    nestedButton.dispatchEvent(dragEvent('dragstart', dt))
    const over = dragEvent('dragover', dt)
    rootEl.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    expect(rootEl.classList.contains('drop-target-root')).toBe(true)
    rootEl.dispatchEvent(dragEvent('drop', dt))
    await flush()

    expect(onMove).toHaveBeenCalledWith('C:\\notes\\sub\\b.md', ROOT)
    expect(rootEl.textContent).toContain('b.md')
  })

  it('polls_for_changes_without_rebuilding_when_unchanged', async () => {
    const { rootEl, tree, dirs, listDirectory } = setup({ pollIntervalMs: 10 })
    vi.useFakeTimers()
    await tree.setRoot(ROOT)
    const buttonBefore = rootEl.querySelector('.tree-file')
    const callsBefore = listDirectory.mock.calls.length

    await vi.advanceTimersByTimeAsync(10)
    expect(listDirectory.mock.calls.length).toBeGreaterThan(callsBefore)
    expect(rootEl.querySelector('.tree-file')).toBe(buttonBefore)

    dirs.set(ROOT, [
      ...rootEntries,
      { name: 'new.md', path: 'C:\\notes\\new.md', isDir: false },
    ])
    await vi.advanceTimersByTimeAsync(10)

    expect(rootEl.textContent).toContain('new.md')
    expect(rootEl.querySelector('.tree-file')).not.toBe(buttonBefore)
  })

  it('polling_preserves_expanded_directories_and_active_file', async () => {
    const { rootEl, tree, dirs } = setup({ pollIntervalMs: 10 })
    vi.useFakeTimers()
    await tree.setRoot(ROOT)
    ;(rootEl.querySelector('.tree-dir') as HTMLButtonElement).click()
    await vi.advanceTimersByTimeAsync(1)
    tree.setActive('C:\\notes\\sub\\b.md')

    dirs.set(SUB, [
      ...subEntries,
      { name: 'c.md', path: 'C:\\notes\\sub\\c.md', isDir: false },
    ])
    await vi.advanceTimersByTimeAsync(10)

    const children = rootEl.querySelector('.tree-children') as HTMLElement
    expect(children.hidden).toBe(false)
    expect(children.textContent).toContain('c.md')
    expect(
      rootEl.querySelector('.tree-file.active')?.getAttribute('data-path'),
    ).toBe('C:\\notes\\sub\\b.md')
  })

  it('polling_pauses_while_editing_and_resumes_after_cancel', async () => {
    const { rootEl, tree, dirs, listDirectory } = setup({ pollIntervalMs: 10 })
    vi.useFakeTimers()
    await tree.setRoot(ROOT)
    await tree.startNewDirectory()
    const calls = listDirectory.mock.calls.length

    dirs.set(ROOT, [
      ...rootEntries,
      { name: 'external.md', path: 'C:\\notes\\external.md', isDir: false },
    ])
    await vi.advanceTimersByTimeAsync(10)
    expect(listDirectory.mock.calls.length).toBe(calls)
    expect(rootEl.textContent).not.toContain('external.md')

    const input = rootEl.querySelector('.tree-input') as HTMLInputElement
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.advanceTimersByTimeAsync(10)
    expect(rootEl.textContent).toContain('external.md')
  })

  it('dispose_stops_polling_and_closes_menu', async () => {
    const { rootEl, tree, listDirectory } = setup({ pollIntervalMs: 10 })
    vi.useFakeTimers()
    await tree.setRoot(ROOT)
    openMenu(rootEl.querySelector('.tree-file') as HTMLElement)
    tree.dispose()
    expect(document.querySelector('.tree-context-menu')).toBeNull()
    const calls = listDirectory.mock.calls.length
    await vi.advanceTimersByTimeAsync(30)
    expect(listDirectory.mock.calls.length).toBe(calls)
  })
})
