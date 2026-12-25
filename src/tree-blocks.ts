import './tree-blocks.css'

const TREE_CLASS = 'typora-code-tree'
const TREE_VIEW_CLASS = 'typora-code-tree-view'
const TREE_CODE_CLASS = 'typora-code-tree-code'
const TREE_LAYER_CLASS = 'typora-tree-layer'
const TREE_PANEL_CLASS = 'typora-tree-view'
const TREE_PANEL_TREE_CLASS = 'typora-tree-view--tree'
const TREE_PANEL_CODE_CLASS = 'typora-tree-view--code'
const TREE_ROW_COPY_RESET_MS = 1200

const BRANCH_PATTERN =
  /^([│| \t]*)(?:├──|└──|├─|└─|\|--|`--|\+--)\s*(.*)$/
const COMMENT_PATTERN = /^(.*?)(?:\s{2,}#\s*|\s+#\s*)(.*)$/

const CHEVRON_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>'
const FOLDER_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>'
const FILE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><path d="M14 3v5h5"></path><path d="M9 13h6M9 17h6"></path></svg>'
const SEARCH_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>'
const EXPAND_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"></path><path d="M20 4l-7 7"></path><path d="M10 20H4v-6"></path><path d="M4 20l7-7"></path></svg>'
const COPY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>'

export interface TreeNode {
  name: string
  comment: string
  isDir: boolean
  path: string
  children: TreeNode[]
}

export interface TreeBlockOptions {
  copyText?: (text: string) => Promise<void> | void
}

interface TreePanel {
  node: HTMLElement
  root: HTMLElement
  title: HTMLElement
  modeButtons: Record<'tree' | 'code', HTMLButtonElement>
  searchButton: HTMLButtonElement
  searchRow: HTMLElement
  searchInput: HTMLInputElement
  expandButton: HTMLButtonElement
  copyButton: HTMLButtonElement
  body: HTMLElement
  source: string | null
  tree: TreeNode[]
  mode: 'tree' | 'code'
  collapsed: Set<string>
  query: string
  searchOpen: boolean
  lastOpacity: string
  timers: Set<number>
}

interface TreeLine {
  depth: number
  name: string
  comment: string
}

function cleanLanguage(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\u200b/g, '').trim()
}

function parseTreeLine(rawLine: string): TreeLine | null {
  const line = rawLine.replace(/\t/g, '    ').replace(/\s+$/, '')
  if (!line.trim()) {
    return null
  }
  const branch = BRANCH_PATTERN.exec(line)
  let depth: number
  let raw: string
  if (branch) {
    depth = Math.max(0, Math.round(branch[1].length / 4)) + 1
    raw = branch[2]
  } else {
    const indent = line.length - line.trimStart().length
    depth = Math.round(indent / 4)
    raw = line.trim()
  }
  if (/^[│|]+$/.test(raw.trim())) {
    return null
  }
  const commentMatch = COMMENT_PATTERN.exec(raw)
  const name = (commentMatch ? commentMatch[1] : raw).trim()
  const comment = commentMatch ? commentMatch[2].trim() : ''
  if (!name) {
    return null
  }
  return { depth: Math.max(0, depth), name, comment }
}

function finalizeTree(nodes: TreeNode[], parentPath = ''): void {
  for (const node of nodes) {
    const cleanName = node.name.replace(/[\\/]+$/, '')
    node.path = parentPath ? `${parentPath}/${cleanName}` : cleanName || node.name
    node.isDir = /[\\/]$/.test(node.name) || node.children.length > 0
    finalizeTree(node.children, node.path)
  }
}

export function parseDirectoryTree(source: string): TreeNode[] {
  const entries = source
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(parseTreeLine)
    .filter((entry): entry is TreeLine => entry !== null)
  const roots: TreeNode[] = []
  const stack: Array<TreeNode | undefined> = []
  for (const entry of entries) {
    const node: TreeNode = {
      name: entry.name,
      comment: entry.comment,
      isDir: false,
      path: '',
      children: [],
    }
    while (stack.length > entry.depth) {
      stack.pop()
    }
    const parent = entry.depth > 0 ? stack[entry.depth - 1] : undefined
    if (parent) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
    stack[entry.depth] = node
    stack.length = entry.depth + 1
  }
  finalizeTree(roots)
  return roots
}

function collectFolderPaths(nodes: TreeNode[], result: string[] = []): string[] {
  for (const node of nodes) {
    if (node.isDir && node.children.length > 0) {
      result.push(node.path)
      collectFolderPaths(node.children, result)
    }
  }
  return result
}

function matchesQuery(node: TreeNode, query: string): boolean {
  if (!query) {
    return true
  }
  return (
    node.name.toLowerCase().includes(query) ||
    node.comment.toLowerCase().includes(query)
  )
}

function subtreeMatches(node: TreeNode, query: string): boolean {
  return (
    matchesQuery(node, query) ||
    node.children.some((child) => subtreeMatches(child, query))
  )
}

export function setupTreeBlocks(
  container: HTMLElement,
  options: TreeBlockOptions = {},
): () => void {
  const layer = document.createElement('div')
  layer.className = TREE_LAYER_CLASS
  container.appendChild(layer)

  const panels = new Map<HTMLElement, TreePanel>()
  let previousNodes: HTMLElement[] = []
  let scheduled = false
  let frame = 0
  let disposed = false

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (options.copyText) {
        await options.copyText(text)
      } else {
        await navigator.clipboard.writeText(text)
      }
      return true
    } catch {
      return false
    }
  }

  const scheduleTimer = (panel: TreePanel, callback: () => void, delay: number): void => {
    const timer = window.setTimeout(() => {
      panel.timers.delete(timer)
      callback()
    }, delay)
    panel.timers.add(timer)
  }

  const createIconButton = (
    html: string,
    label: string,
    extraClass: string,
  ): HTMLButtonElement => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `typora-tree-icon-button ${extraClass}`
    button.title = label
    button.setAttribute('aria-label', label)
    button.innerHTML = html
    button.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    return button
  }

  const createPanel = (): TreePanel => {
    const root = document.createElement('div')
    root.className = `${TREE_PANEL_CLASS} ${TREE_PANEL_TREE_CLASS}`
    root.setAttribute('role', 'region')
    root.setAttribute('aria-label', 'Directory tree')

    const header = document.createElement('div')
    header.className = 'typora-tree-header'
    const title = document.createElement('span')
    title.className = 'typora-tree-title'
    title.textContent = 'Directory tree'

    const actions = document.createElement('div')
    actions.className = 'typora-tree-actions'

    const modeSwitch = document.createElement('div')
    modeSwitch.className = 'typora-tree-mode-switch'
    modeSwitch.setAttribute('role', 'group')
    modeSwitch.setAttribute('aria-label', '显示模式')
    const treeButton = document.createElement('button')
    treeButton.type = 'button'
    treeButton.className = 'typora-tree-mode-button active'
    treeButton.textContent = 'Tree'
    treeButton.setAttribute('aria-pressed', 'true')
    const codeButton = document.createElement('button')
    codeButton.type = 'button'
    codeButton.className = 'typora-tree-mode-button'
    codeButton.textContent = '代码'
    codeButton.setAttribute('aria-pressed', 'false')
    for (const button of [treeButton, codeButton]) {
      button.addEventListener('mousedown', (event) => {
        event.preventDefault()
      })
    }
    modeSwitch.append(treeButton, codeButton)

    const searchButton = createIconButton(
      SEARCH_ICON,
      '搜索目录',
      'typora-tree-search-button',
    )
    const expandButton = createIconButton(
      EXPAND_ICON,
      '折叠全部',
      'typora-tree-expand-button',
    )
    const copyButton = createIconButton(
      COPY_ICON,
      '复制代码',
      'typora-tree-copy-button',
    )
    actions.append(modeSwitch, searchButton, expandButton, copyButton)
    header.append(title, actions)

    const searchRow = document.createElement('div')
    searchRow.className = 'typora-tree-search-row'
    searchRow.hidden = true
    const searchInput = document.createElement('input')
    searchInput.type = 'search'
    searchInput.className = 'typora-tree-search-input'
    searchInput.placeholder = '搜索目录或文件'
    searchInput.setAttribute('aria-label', '搜索目录或文件')
    searchRow.appendChild(searchInput)

    const body = document.createElement('div')
    body.className = 'typora-tree-body'
    body.setAttribute('role', 'tree')

    root.append(header, searchRow, body)
    layer.appendChild(root)

    const panel: TreePanel = {
      node: container,
      root,
      title,
      modeButtons: { tree: treeButton, code: codeButton },
      searchButton,
      searchRow,
      searchInput,
      expandButton,
      copyButton,
      body,
      source: null,
      tree: [],
      mode: 'tree',
      collapsed: new Set(),
      query: '',
      searchOpen: false,
      lastOpacity: '',
      timers: new Set(),
    }

    treeButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      setPanelMode(panel, 'tree')
    })
    codeButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      setPanelMode(panel, 'code')
    })
    searchButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (panel.mode !== 'tree') {
        panel.mode = 'tree'
      }
      panel.searchOpen = !panel.searchOpen
      if (!panel.searchOpen) {
        panel.query = ''
        panel.searchInput.value = ''
        renderPanelBody(panel)
      }
      syncAll()
      if (panel.searchOpen) {
        panel.searchInput.focus()
      }
    })
    expandButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      toggleAllFolders(panel)
    })
    copyButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      void copyPanelCode(panel)
    })
    searchInput.addEventListener('input', () => {
      panel.query = searchInput.value
      renderPanelBody(panel)
      syncAll()
    })
    searchInput.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        panel.searchOpen = false
        panel.query = ''
        panel.searchInput.value = ''
        renderPanelBody(panel)
        syncAll()
      }
    })
    root.addEventListener('mousedown', (event) => {
      const target = event.target
      if (target instanceof Element && target.closest('input')) {
        return
      }
      event.preventDefault()
    })
    root.addEventListener('click', (event) => {
      event.stopPropagation()
    })

    return panel
  }

  function updatePanelButtons(panel: TreePanel): void {
    const isCode = panel.mode === 'code'
    const treeButton = panel.modeButtons.tree
    const codeButton = panel.modeButtons.code
    treeButton.classList.toggle('active', !isCode)
    treeButton.setAttribute('aria-pressed', String(!isCode))
    codeButton.classList.toggle('active', isCode)
    codeButton.setAttribute('aria-pressed', String(isCode))
    panel.searchRow.hidden = !panel.searchOpen || isCode
    const folders = collectFolderPaths(panel.tree)
    const allCollapsed =
      folders.length > 0 && folders.every((path) => panel.collapsed.has(path))
    const expandLabel = allCollapsed ? '展开全部' : '折叠全部'
    panel.expandButton.title = expandLabel
    panel.expandButton.setAttribute('aria-label', expandLabel)
  }

  function renderPanelBody(panel: TreePanel): void {
    const rows = panel.body
    rows.replaceChildren()
    if (panel.tree.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'typora-tree-empty'
      empty.textContent = '没有可显示的目录'
      rows.appendChild(empty)
      return
    }
    const query = panel.query.trim().toLowerCase()
    appendTreeRows(rows, panel.tree, 0, panel, query, false)
  }

  function appendTreeRows(
    containerElement: HTMLElement,
    nodes: TreeNode[],
    depth: number,
    panel: TreePanel,
    query: string,
    showAll: boolean,
  ): void {
    for (const node of nodes) {
      if (query && !showAll && !subtreeMatches(node, query)) {
        continue
      }
      const row = createTreeRow(node, depth, panel, query)
      containerElement.appendChild(row)
      if (node.children.length === 0) {
        continue
      }
      const collapsed = !query && panel.collapsed.has(node.path)
      if (collapsed) {
        continue
      }
      const childShowAll = showAll || (query !== '' && matchesQuery(node, query))
      appendTreeRows(
        containerElement,
        node.children,
        depth + 1,
        panel,
        query,
        childShowAll,
      )
    }
  }

  function createTreeRow(
    node: TreeNode,
    depth: number,
    panel: TreePanel,
    query: string,
  ): HTMLElement {
    const row = document.createElement('div')
    row.className = `typora-tree-row${node.isDir ? ' is-directory' : ''}${
      depth === 0 ? ' typora-tree-root-row' : ''
    }`
    row.style.setProperty('--tree-depth', String(depth))
    row.dataset.treePath = node.path
    row.setAttribute('role', 'treeitem')
    row.setAttribute('aria-level', String(depth + 1))

    const hasChildren = node.isDir && node.children.length > 0
    const collapsed = hasChildren && !query && panel.collapsed.has(node.path)
    if (hasChildren) {
      row.setAttribute('aria-expanded', String(!collapsed))
    }

    const chevron = document.createElement('span')
    chevron.className = `typora-tree-chevron${
      hasChildren ? '' : ' is-leaf'
    }${collapsed ? ' is-collapsed' : ''}`
    chevron.innerHTML = CHEVRON_ICON

    const icon = document.createElement('span')
    icon.className = `typora-tree-icon${node.isDir ? ' is-folder' : ' is-file'}`
    icon.innerHTML = node.isDir ? FOLDER_ICON : FILE_ICON

    const name = document.createElement('span')
    name.className = 'typora-tree-name'
    name.textContent = node.name

    row.append(chevron, icon, name)

    if (node.comment) {
      const comment = document.createElement('span')
      comment.className = 'typora-tree-comment'
      comment.textContent = node.comment
      row.appendChild(comment)
    }

    if (hasChildren) {
      row.addEventListener('click', (event) => {
        const target = event.target
        if (target instanceof Element && target.closest('.typora-tree-path-button')) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        toggleFolder(panel, node.path)
      })
    }

    const copyPathButton = document.createElement('button')
    copyPathButton.type = 'button'
    copyPathButton.className = 'typora-tree-path-button'
    copyPathButton.title = 'Copy path'
    copyPathButton.setAttribute('aria-label', `复制路径：${node.path}`)
    copyPathButton.innerHTML = `${COPY_ICON}<span>Copy path</span>`
    copyPathButton.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    copyPathButton.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      void copyTreePath(panel, node.path, copyPathButton)
    })
    row.appendChild(copyPathButton)
    return row
  }

  function toggleFolder(panel: TreePanel, path: string): void {
    if (panel.collapsed.has(path)) {
      panel.collapsed.delete(path)
    } else {
      panel.collapsed.add(path)
    }
    renderPanelBody(panel)
    syncAll()
  }

  function toggleAllFolders(panel: TreePanel): void {
    const folders = collectFolderPaths(panel.tree)
    if (folders.length === 0) {
      return
    }
    const allCollapsed = folders.every((path) => panel.collapsed.has(path))
    if (allCollapsed) {
      panel.collapsed.clear()
    } else {
      for (const path of folders) {
        panel.collapsed.add(path)
      }
    }
    renderPanelBody(panel)
    syncAll()
  }

  async function copyTreePath(
    panel: TreePanel,
    path: string,
    button: HTMLButtonElement,
  ): Promise<void> {
    const copied = await copyText(path)
    const label = button.querySelector<HTMLElement>('span')
    if (label) {
      label.textContent = copied ? '已复制' : '复制失败'
    }
    button.classList.toggle('is-copied', copied)
    scheduleTimer(
      panel,
      () => {
        if (label) {
          label.textContent = 'Copy path'
        }
        button.classList.remove('is-copied')
      },
      TREE_ROW_COPY_RESET_MS,
    )
  }

  async function copyPanelCode(panel: TreePanel): Promise<void> {
    const raw = panel.source ?? ''
    const text = raw.endsWith('\n') ? raw.slice(0, -1) : raw
    const copied = await copyText(text)
    const message = copied ? '已复制' : '复制失败'
    panel.copyButton.classList.toggle('is-copied', copied)
    panel.copyButton.title = message
    panel.copyButton.setAttribute('aria-label', message)
    scheduleTimer(
      panel,
      () => {
        panel.copyButton.classList.remove('is-copied')
        panel.copyButton.title = '复制代码'
        panel.copyButton.setAttribute('aria-label', '复制代码')
      },
      TREE_ROW_COPY_RESET_MS,
    )
  }

  function setPanelMode(panel: TreePanel, mode: 'tree' | 'code'): void {
    if (panel.mode === mode) {
      return
    }
    panel.mode = mode
    syncAll()
    if (mode === 'code') {
      focusCodeBlock(panel.node)
    }
  }

  function focusCodeBlock(node: HTMLElement): void {
    if (!node.isConnected) {
      return
    }
    const code = node.querySelector<HTMLElement>(
      'pre.vditor-ir__marker--pre > code',
    )
    const reset = container.querySelector<HTMLElement>(
      '.vditor-ir .vditor-reset',
    )
    if (!code || !reset) {
      return
    }
    const range = document.createRange()
    const text = code.firstChild
    if (text && text.nodeType === Node.TEXT_NODE) {
      const value = text.textContent ?? ''
      const offset = value.endsWith('\n')
        ? Math.max(0, value.length - 1)
        : value.length
      range.setStart(text, offset)
      range.collapse(true)
    } else {
      range.selectNodeContents(code)
      range.collapse(false)
    }
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    reset.focus()
  }

  function isCaretInCode(node: HTMLElement): boolean {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) {
      return false
    }
    const code = node.querySelector<HTMLElement>(
      'pre.vditor-ir__marker--pre > code',
    )
    return !!code && code.contains(selection.getRangeAt(0).startContainer)
  }

  function applyNodeClasses(node: HTMLElement, panel: TreePanel): void {
    if (!node.classList.contains(TREE_CLASS)) {
      node.classList.add(TREE_CLASS)
    }
    const isTreeView = panel.mode === 'tree'
    if (node.classList.contains(TREE_VIEW_CLASS) !== isTreeView) {
      node.classList.toggle(TREE_VIEW_CLASS, isTreeView)
    }
    if (node.classList.contains(TREE_CODE_CLASS) !== !isTreeView) {
      node.classList.toggle(TREE_CODE_CLASS, !isTreeView)
    }
  }

  function clearNodeAppearance(node: HTMLElement): void {
    node.classList.remove(TREE_CLASS, TREE_VIEW_CLASS, TREE_CODE_CLASS)
    if (node.style.minHeight) {
      node.style.minHeight = ''
    }
  }

  function releasePanel(node: HTMLElement, panel: TreePanel): void {
    for (const timer of panel.timers) {
      window.clearTimeout(timer)
    }
    panel.timers.clear()
    panel.root.remove()
    panels.delete(node)
    if (node.isConnected) {
      clearNodeAppearance(node)
    }
  }

  function clearTreeNode(node: HTMLElement): void {
    const panel = panels.get(node)
    if (panel) {
      releasePanel(node, panel)
    } else if (
      node.classList.contains(TREE_CLASS) ||
      node.style.minHeight
    ) {
      clearNodeAppearance(node)
    }
  }

  function getOrCreatePanel(node: HTMLElement, index: number): TreePanel {
    const existing = panels.get(node)
    if (existing) {
      return existing
    }
    const previousNode = previousNodes[index]
    const candidate =
      previousNode && previousNode !== node
        ? panels.get(previousNode)
        : undefined
    if (candidate && !candidate.node.isConnected) {
      panels.delete(previousNode)
      candidate.node = node
      panels.set(node, candidate)
      return candidate
    }
    const panel = createPanel()
    panel.node = node
    panels.set(node, panel)
    return panel
  }

  function positionPanel(
    node: HTMLElement,
    panel: TreePanel,
    containerRect: DOMRect,
    scrollTop: number,
  ): void {
    const nodeRect = node.getBoundingClientRect()
    if (nodeRect.width === 0) {
      panel.root.style.display = 'none'
      return
    }
    const rootStyle = panel.root.style
    rootStyle.display = 'block'
    rootStyle.left = `${nodeRect.left - containerRect.left}px`
    rootStyle.top = `${nodeRect.top - containerRect.top + scrollTop}px`
    rootStyle.width = `${nodeRect.width}px`
    const isTreeView = panel.mode === 'tree'
    panel.root.classList.toggle(TREE_PANEL_CODE_CLASS, !isTreeView)
    panel.root.classList.toggle(TREE_PANEL_TREE_CLASS, isTreeView)
    if (isTreeView) {
      const height = Math.ceil(panel.root.getBoundingClientRect().height)
      const minHeight = height > 0 ? `${height}px` : ''
      if (node.style.minHeight !== minHeight) {
        node.style.minHeight = minHeight
      }
    } else if (node.style.minHeight) {
      node.style.minHeight = ''
    }
    const opacity = getComputedStyle(node).opacity
    if (panel.lastOpacity !== opacity) {
      panel.lastOpacity = opacity
      rootStyle.opacity = opacity
    }
  }

  function syncAll(): void {
    if (disposed) {
      return
    }
    const sourceMode = document.documentElement.classList.contains('source-mode')
    layer.hidden = sourceMode
    if (sourceMode) {
      return
    }
    const nodes = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.vditor-ir__node[data-type="code-block"]',
      ),
    )
    const activePanels = new Set<TreePanel>()
    const containerRect = container.getBoundingClientRect()
    const scrollTop = container.scrollTop

    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index]
      const infoElement = node.querySelector<HTMLElement>(
        '.vditor-ir__marker--info',
      )
      const language = cleanLanguage(infoElement?.textContent)
      const editableCode = node.querySelector<HTMLElement>(
        'pre.vditor-ir__marker--pre > code',
      )
      const source = editableCode?.textContent ?? ''
      if (language.toLowerCase() !== 'tree' || source.trim() === '') {
        clearTreeNode(node)
        continue
      }
      const tree = parseDirectoryTree(source)
      if (tree.length === 0) {
        clearTreeNode(node)
        continue
      }

      let panel = panels.get(node)
      if (!panel) {
        panel = getOrCreatePanel(node, index)
        if (isCaretInCode(node)) {
          panel.mode = 'code'
        }
      }
      panel.node = node
      if (panel.source !== source) {
        panel.source = source
        panel.tree = tree
        renderPanelBody(panel)
      }
      activePanels.add(panel)
      applyNodeClasses(node, panel)
      updatePanelButtons(panel)
      positionPanel(node, panel, containerRect, scrollTop)
    }

    for (const [node, panel] of Array.from(panels.entries())) {
      if (!activePanels.has(panel)) {
        releasePanel(node, panel)
      }
    }
    previousNodes = nodes
  }

  function scheduleSync(): void {
    if (scheduled || disposed) {
      return
    }
    scheduled = true
    frame = window.requestAnimationFrame(() => {
      scheduled = false
      frame = 0
      syncAll()
    })
  }

  const observer = new MutationObserver(scheduleSync)
  const vditorRoot = container.querySelector<HTMLElement>('.vditor') ?? container
  observer.observe(vditorRoot, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  })
  const rootObserver = new MutationObserver(scheduleSync)
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  })
  const resizeObserver = new ResizeObserver(scheduleSync)
  resizeObserver.observe(container)
  const contentResizeObserver = new ResizeObserver(scheduleSync)
  const resetElement = container.querySelector<HTMLElement>(
    '.vditor-ir .vditor-reset',
  )
  if (resetElement) {
    contentResizeObserver.observe(resetElement)
  }
  window.addEventListener('resize', scheduleSync)
  syncAll()

  return () => {
    disposed = true
    observer.disconnect()
    rootObserver.disconnect()
    resizeObserver.disconnect()
    contentResizeObserver.disconnect()
    window.removeEventListener('resize', scheduleSync)
    if (frame !== 0) {
      window.cancelAnimationFrame(frame)
    }
    for (const [node, panel] of Array.from(panels.entries())) {
      releasePanel(node, panel)
    }
    layer.remove()
  }
}
