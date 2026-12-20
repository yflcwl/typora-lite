// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FileTree, type DirEntry } from './tree'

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

function setup(entries: DirEntry[] = rootEntries) {
  document.body.innerHTML = '<div id="tree"></div>'
  const rootEl = document.getElementById('tree') as HTMLElement
  const listDirectory = vi.fn(async (path: string) => {
    if (path === ROOT) {
      return entries
    }
    if (path === SUB) {
      return subEntries
    }
    return []
  })
  const onSelectFile = vi.fn()
  const onError = vi.fn()
  const tree = new FileTree(rootEl, { listDirectory, onSelectFile, onError })
  return { rootEl, tree, listDirectory, onSelectFile, onError }
}

describe('FileTree', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('renders_root_entries_and_empty_state', async () => {
    const { rootEl, tree, listDirectory } = setup()

    await tree.setRoot(null)
    expect(rootEl.textContent).toContain('打开一个文件夹以查看 Markdown 文件')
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

    const dirButton = rootEl.querySelector('.tree-dir') as HTMLButtonElement
    dirButton.click()
    await flush()

    expect(listDirectory).toHaveBeenCalledTimes(2)
    expect(listDirectory).toHaveBeenLastCalledWith(SUB)
    const children = rootEl.querySelector('.tree-children') as HTMLElement
    expect(children.hidden).toBe(false)
    expect(children.textContent).toContain('b.md')

    dirButton.click()
    await flush()

    expect(listDirectory).toHaveBeenCalledTimes(2)
    expect(children.hidden).toBe(true)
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
    const { rootEl, tree } = setup(entries)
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
})
