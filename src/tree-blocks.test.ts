// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  parseDirectoryTree,
  setupTreeBlocks,
  type TreeNode,
} from './tree-blocks'

const SAMPLE_TREE = [
  'eval_workspace/',
  '├── datasets/                     # 【只读】原始快照数据集',
  '│   └── bid_eval_v1.jsonl',
  '├── runs/                         # 【每次跑完新生成】评测报告',
  '│   ├── 20261225_prompt_v1/',
  '│   │   ├── summary.json          # 本次总览',
  '│   │   └── details.jsonl         # 每条 Case 的详细记录',
  '│   └── 20261226_prompt_v2/',
  '│       ├── summary.json',
  '│       └── details.jsonl',
].join('\n')

function mountTreeBlock(text: string, language = 'tree') {
  document.body.innerHTML =
    '<div id="editor">' +
    '<div class="vditor"><div class="vditor-ir">' +
    '<pre class="vditor-reset" contenteditable="true">' +
    '<div class="vditor-ir__node" data-type="code-block">' +
    '<span class="vditor-ir__marker vditor-ir__marker--info" data-type="code-block-info">' +
    language +
    '</span>' +
    '<pre class="vditor-ir__marker--pre"><code>' +
    text +
    '</code></pre>' +
    '</div>' +
    '</pre></div></div></div>'
  return document.getElementById('editor') as HTMLElement
}

function childNames(node: TreeNode): string[] {
  return node.children.map((child) => child.name)
}

describe('directory tree parsing', () => {
  it('parses nested folders, files, comments, and paths', () => {
    const tree = parseDirectoryTree(SAMPLE_TREE)
    expect(tree).toHaveLength(1)
    const root = tree[0]
    expect(root.name).toBe('eval_workspace/')
    expect(root.isDir).toBe(true)
    expect(root.path).toBe('eval_workspace')
    expect(childNames(root)).toEqual(['datasets/', 'runs/'])
    expect(root.children[0].comment).toBe('【只读】原始快照数据集')
    expect(root.children[0].children[0].isDir).toBe(false)
    expect(root.children[0].children[0].path).toBe(
      'eval_workspace/datasets/bid_eval_v1.jsonl',
    )
    const runs = root.children[1]
    expect(runs.comment).toBe('【每次跑完新生成】评测报告')
    expect(runs.children.map((child) => child.name)).toEqual([
      '20261225_prompt_v1/',
      '20261226_prompt_v2/',
    ])
    const summary = runs.children[0].children[0]
    expect(summary.comment).toBe('本次总览')
    expect(summary.path).toBe(
      'eval_workspace/runs/20261225_prompt_v1/summary.json',
    )
  })

  it('ignores blank lines and parses ascii connectors', () => {
    const tree = parseDirectoryTree(
      ['root/', '|-- a/', '|   `-- b.txt  # note', ''].join('\n'),
    )
    expect(tree[0].children[0].name).toBe('a/')
    expect(tree[0].children[0].children[0].name).toBe('b.txt')
    expect(tree[0].children[0].children[0].comment).toBe('note')
  })
})

describe('tree block rendering', () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
        unobserve(): void {}
      },
    )
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        const isEditor = this.id === 'editor'
        const left = isEditor ? 0 : 100
        const top = isEditor ? 0 : 50
        const width = isEditor ? 800 : 300
        const height = isEditor ? 600 : 100
        return {
          x: left,
          y: top,
          left,
          top,
          width,
          height,
          right: left + width,
          bottom: top + height,
          toJSON: () => ({}),
        }
      },
    )
  })

  afterEach(() => {
    document.documentElement.classList.remove('source-mode')
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders a tree view for tree code blocks and positions it over the block', () => {
    const container = mountTreeBlock(`${SAMPLE_TREE}\n`)
    const cleanup = setupTreeBlocks(container, { copyText: vi.fn() })
    const node = container.querySelector(
      '.vditor-ir__node[data-type="code-block"]',
    ) as HTMLElement
    const panel = container.querySelector('.typora-tree-view') as HTMLElement

    expect(node.classList.contains('typora-code-tree')).toBe(true)
    expect(node.classList.contains('typora-code-tree-view')).toBe(true)
    expect(node.classList.contains('typora-code-tree-code')).toBe(false)
    expect(panel).not.toBeNull()
    expect(panel.style.display).toBe('block')
    expect(panel.style.left).toBe('100px')
    expect(panel.style.top).toBe('50px')
    expect(panel.style.width).toBe('300px')
    expect(node.style.minHeight).toBe('100px')
    expect(panel.querySelector('.typora-tree-title')?.textContent).toBe(
      'Directory tree',
    )
    const rows = panel.querySelectorAll('.typora-tree-row')
    expect(rows).toHaveLength(10)
    expect(rows[0].getAttribute('data-tree-path')).toBe('eval_workspace')
    expect(rows[0].classList.contains('typora-tree-root-row')).toBe(true)
    expect(rows[1].querySelector('.typora-tree-icon.is-folder')).not.toBeNull()
    expect(
      rows[2].querySelector('.typora-tree-icon.is-file'),
    ).not.toBeNull()
    expect(rows[1].querySelector('.typora-tree-comment')?.textContent).toBe(
      '【只读】原始快照数据集',
    )
    cleanup()
    expect(container.querySelector('.typora-tree-view')).toBeNull()
  })

  it('switches between tree and code modes with the header buttons', () => {
    const container = mountTreeBlock(`${SAMPLE_TREE}\n`)
    const cleanup = setupTreeBlocks(container, { copyText: vi.fn() })
    const node = container.querySelector(
      '.vditor-ir__node[data-type="code-block"]',
    ) as HTMLElement
    const panel = container.querySelector('.typora-tree-view') as HTMLElement
    const buttons = panel.querySelectorAll<HTMLButtonElement>(
      '.typora-tree-mode-button',
    )

    buttons[1].click()
    expect(node.classList.contains('typora-code-tree-code')).toBe(true)
    expect(node.classList.contains('typora-code-tree-view')).toBe(false)
    expect(panel.classList.contains('typora-tree-view--code')).toBe(true)
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true')

    buttons[0].click()
    expect(node.classList.contains('typora-code-tree-view')).toBe(true)
    expect(node.classList.contains('typora-code-tree-code')).toBe(false)
    expect(panel.classList.contains('typora-tree-view--tree')).toBe(true)
    cleanup()
  })

  it('collapses folders and toggles all folders with the expand button', () => {
    const container = mountTreeBlock(`${SAMPLE_TREE}\n`)
    const cleanup = setupTreeBlocks(container, { copyText: vi.fn() })
    const panel = container.querySelector('.typora-tree-view') as HTMLElement
    const row = panel.querySelector(
      '.typora-tree-row[data-tree-path="eval_workspace/runs"]',
    ) as HTMLElement

    row.click()
    expect(panel.querySelectorAll('.typora-tree-row')).toHaveLength(4)
    expect(
      panel
        .querySelector('.typora-tree-row[data-tree-path="eval_workspace/runs"]')
        ?.getAttribute('aria-expanded'),
    ).toBe('false')

    const expandButton = panel.querySelector(
      '.typora-tree-expand-button',
    ) as HTMLButtonElement
    expandButton.click()
    expect(panel.querySelectorAll('.typora-tree-row')).toHaveLength(1)
    expect(expandButton.title).toBe('展开全部')

    expandButton.click()
    expect(panel.querySelectorAll('.typora-tree-row')).toHaveLength(10)
    expect(expandButton.title).toBe('折叠全部')
    cleanup()
  })

  it('filters rows through the search input', () => {
    const container = mountTreeBlock(`${SAMPLE_TREE}\n`)
    const cleanup = setupTreeBlocks(container, { copyText: vi.fn() })
    const panel = container.querySelector('.typora-tree-view') as HTMLElement
    const searchButton = panel.querySelector(
      '.typora-tree-search-button',
    ) as HTMLButtonElement
    const searchInput = panel.querySelector(
      '.typora-tree-search-input',
    ) as HTMLInputElement

    searchButton.click()
    expect(panel.querySelector('.typora-tree-search-row')?.hasAttribute('hidden')).toBe(
      false,
    )
    searchInput.value = 'details'
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))

    const paths = Array.from(
      panel.querySelectorAll<HTMLElement>('.typora-tree-row'),
    ).map((item) => item.dataset.treePath)
    expect(paths).toEqual([
      'eval_workspace',
      'eval_workspace/runs',
      'eval_workspace/runs/20261225_prompt_v1',
      'eval_workspace/runs/20261225_prompt_v1/details.jsonl',
      'eval_workspace/runs/20261226_prompt_v2',
      'eval_workspace/runs/20261226_prompt_v2/details.jsonl',
    ])
    cleanup()
  })

  it('copies a row path and the raw tree code with feedback', async () => {
    const container = mountTreeBlock(`${SAMPLE_TREE}\n`)
    const copyText = vi.fn().mockResolvedValue(undefined)
    const cleanup = setupTreeBlocks(container, { copyText })
    const panel = container.querySelector('.typora-tree-view') as HTMLElement
    const pathButton = panel.querySelector(
      '.typora-tree-row[data-tree-path="eval_workspace/runs"] .typora-tree-path-button',
    ) as HTMLButtonElement

    pathButton.click()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(copyText).toHaveBeenLastCalledWith('eval_workspace/runs')
    expect(pathButton.textContent).toContain('已复制')

    const copyButton = panel.querySelector(
      '.typora-tree-copy-button',
    ) as HTMLButtonElement
    copyButton.click()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(copyText).toHaveBeenLastCalledWith(SAMPLE_TREE)
    expect(copyButton.title).toBe('已复制')
    cleanup()
  })

  it('falls back to the code block when the tree source is empty', () => {
    const container = mountTreeBlock('\n')
    const cleanup = setupTreeBlocks(container, { copyText: vi.fn() })
    const node = container.querySelector(
      '.vditor-ir__node[data-type="code-block"]',
    ) as HTMLElement
    expect(node.classList.contains('typora-code-tree')).toBe(false)
    expect(container.querySelector('.typora-tree-view')).toBeNull()
    cleanup()
  })
})
