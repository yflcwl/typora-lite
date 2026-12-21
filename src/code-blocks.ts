const MIRROR_CLASS = 'typora-code-mirror'
const LAYER_CLASS = 'typora-code-mirror-layer'
const MERMAID_CLASS = 'typora-code-mermaid'
const LANGUAGE_DROPDOWN_CLASS = 'code-language-dropdown'
const LANGUAGE_OPTION_CLASS = 'code-language-option'

const MANUAL_ALIASES: Record<string, string[]> = {
  bash: ['sh', 'shell', 'zsh'],
  cpp: ['c++'],
  csharp: ['c#', 'cs'],
  go: ['golang'],
  javascript: ['js', 'jsx'],
  markdown: ['md'],
  mermaid: [],
  plaintext: ['text', 'txt'],
  python: ['py'],
  typescript: ['ts', 'tsx'],
  xml: ['html', 'svg'],
  yaml: ['yml'],
}

interface LanguageOption {
  value: string
  aliases: string[]
}

interface MirrorEntry {
  mirror: HTMLPreElement
  code: HTMLElement
  language: string | null
  source: string | null
  visible: boolean
  scrollTop: number
  lastOpacity: string
  usedHljs: boolean
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function cleanLanguage(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\u200b/g, '').trim()
}

function highlightCode(code: string, language: string): string {
  const hljs = window.hljs
  if (!hljs) {
    return escapeHtml(code)
  }
  const normalized = language.trim().toLowerCase()
  try {
    if (normalized && hljs.getLanguage(normalized)) {
      return hljs.highlight(code, {
        language: normalized,
        ignoreIllegals: true,
      }).value
    }
    if (!normalized && code.trim() !== '') {
      return hljs.highlightAuto(code).value
    }
  } catch {
    // Fall back to plain escaped text below.
  }
  return escapeHtml(code)
}

function buildLanguageOptions(): LanguageOption[] {
  const map = new Map<string, Set<string>>()
  const hljs = window.hljs
  if (hljs) {
    for (const name of hljs.listLanguages()) {
      const definition = hljs.getLanguage(name)
      const aliases = Array.isArray(definition?.aliases)
        ? definition.aliases
        : []
      map.set(name, new Set(aliases))
    }
  }
  for (const extra of ['mermaid', 'plaintext']) {
    if (!map.has(extra)) {
      map.set(extra, new Set())
    }
  }
  for (const [name, aliases] of Object.entries(MANUAL_ALIASES)) {
    if (!map.has(name)) {
      map.set(name, new Set())
    }
    const aliasSet = map.get(name)
    if (aliasSet) {
      aliases.forEach((alias) => aliasSet.add(alias))
    }
  }
  return Array.from(map.entries())
    .map(([value, aliases]) => ({ value, aliases: Array.from(aliases) }))
    .sort((left, right) => left.value.localeCompare(right.value))
}

function filterLanguageOptions(
  options: LanguageOption[],
  query: string,
): LanguageOption[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) {
    return options
  }
  const ranked: Array<{ option: LanguageOption; rank: number }> = []
  for (const option of options) {
    const value = option.value.toLowerCase()
    const aliases = option.aliases.map((alias) => alias.toLowerCase())
    let rank = -1
    if (value.startsWith(normalized) || aliases.some((alias) => alias.startsWith(normalized))) {
      rank = 0
    } else if (value.includes(normalized) || aliases.some((alias) => alias.includes(normalized))) {
      rank = 1
    }
    if (rank >= 0) {
      ranked.push({ option, rank })
    }
  }
  ranked.sort(
    (left, right) =>
      left.rank - right.rank ||
      left.option.value.localeCompare(right.option.value),
  )
  return ranked.map((item) => item.option)
}

function closestLanguageInfo(node: Node | null | undefined): HTMLElement | null {
  if (!node) {
    return null
  }
  const element = node instanceof Element ? node : node.parentElement
  return element?.closest<HTMLElement>('.vditor-ir__marker--info') ?? null
}

function infoFromSelection(): HTMLElement | null {
  const selection = window.getSelection()
  if (!selection || !selection.anchorNode) {
    return null
  }
  return closestLanguageInfo(selection.anchorNode)
}

export function setupCodeBlockEnhancements(container: HTMLElement): () => void {
  const layer = document.createElement('div')
  layer.className = LAYER_CLASS
  layer.setAttribute('aria-hidden', 'true')
  container.appendChild(layer)

  let languageOptions: LanguageOption[] | null = null
  let optionsBuiltWithHljs = false
  const getLanguageOptions = (): LanguageOption[] => {
    const hasHljs = Boolean(window.hljs)
    if (!languageOptions || (hasHljs && !optionsBuiltWithHljs)) {
      languageOptions = buildLanguageOptions()
      optionsBuiltWithHljs = hasHljs
    }
    return languageOptions
  }
  const dropdown = document.createElement('div')
  dropdown.className = LANGUAGE_DROPDOWN_CLASS
  dropdown.setAttribute('role', 'listbox')
  dropdown.hidden = true
  document.body.appendChild(dropdown)

  const mirrors = new Map<HTMLElement, MirrorEntry>()
  const mermaidRequested = new WeakSet<Element>()
  let scheduled = false
  let frame = 0
  let layoutScheduled = false
  let layoutFrame = 0
  let scroller: HTMLElement | null = null
  let activeInfo: HTMLElement | null = null
  let activeQuery = ''
  let activeBlockIndex = -1
  let filteredLanguages: LanguageOption[] = []
  let activeLanguageIndex = 0
  let applyingLanguage = false

  const closeLanguageDropdown = (): void => {
    if (!dropdown.hidden) {
      dropdown.hidden = true
    }
    activeInfo = null
    activeQuery = ''
    activeBlockIndex = -1
    filteredLanguages = []
    activeLanguageIndex = 0
  }

  const findBlockIndex = (info: HTMLElement): number => {
    const node = info.closest<HTMLElement>('.vditor-ir__node[data-type="code-block"]')
    if (!node) {
      return -1
    }
    return Array.from(
      container.querySelectorAll<HTMLElement>(
        '.vditor-ir__node[data-type="code-block"]',
      ),
    ).indexOf(node)
  }

  const positionLanguageDropdown = (): void => {
    if (!activeInfo || dropdown.hidden) {
      return
    }
    const anchorRect = activeInfo.getBoundingClientRect()
    const dropdownRect = dropdown.getBoundingClientRect()
    const gap = 4
    const spaceBelow = window.innerHeight - anchorRect.bottom - gap - 6
    const spaceAbove = anchorRect.top - gap - 6
    let top = anchorRect.bottom + gap
    if (spaceBelow < dropdownRect.height && spaceAbove > spaceBelow) {
      top = anchorRect.top - dropdownRect.height - gap
    }
    top = Math.max(6, Math.min(top, window.innerHeight - dropdownRect.height - 6))
    const left = Math.max(
      6,
      Math.min(anchorRect.right - dropdownRect.width, window.innerWidth - dropdownRect.width - 6),
    )
    dropdown.style.left = `${left}px`
    dropdown.style.top = `${top}px`
  }

  const updateActiveLanguageOption = (): void => {
    const buttons = Array.from(
      dropdown.querySelectorAll<HTMLButtonElement>(`.${LANGUAGE_OPTION_CLASS}`),
    )
    buttons.forEach((button, index) => {
      const active = index === activeLanguageIndex
      button.classList.toggle('active', active)
      button.setAttribute('aria-selected', String(active))
    })
    buttons[activeLanguageIndex]?.scrollIntoView({ block: 'nearest' })
  }

  const applyLanguage = (value: string): void => {
    let info = activeInfo
    if (!info) {
      return
    }
    if (!info.isConnected && activeBlockIndex >= 0) {
      const nodes = Array.from(
        container.querySelectorAll<HTMLElement>(
          '.vditor-ir__node[data-type="code-block"]',
        ),
      )
      info =
        nodes[activeBlockIndex]?.querySelector<HTMLElement>(
          '.vditor-ir__marker--info',
        ) ?? null
    }
    if (!info) {
      closeLanguageDropdown()
      return
    }
    info.textContent = value
    closeLanguageDropdown()
    applyingLanguage = true
    try {
      info.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          inputType: 'insertReplacementText',
          data: value,
        }),
      )
    } finally {
      applyingLanguage = false
    }
  }

  const renderLanguageDropdown = (
    info: HTMLElement,
    query: string,
  ): void => {
    activeInfo = info
    activeQuery = query
    activeBlockIndex = findBlockIndex(info)
    filteredLanguages = filterLanguageOptions(getLanguageOptions(), query)
    const currentLanguage = cleanLanguage(info.textContent)
    if (query.trim() === '') {
      const currentIndex = filteredLanguages.findIndex(
        (option) => option.value === currentLanguage,
      )
      activeLanguageIndex = currentIndex >= 0 ? currentIndex : 0
    } else {
      activeLanguageIndex = 0
    }

    dropdown.replaceChildren()
    dropdown.hidden = false
    if (filteredLanguages.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'code-language-empty'
      empty.textContent = '无匹配选项'
      dropdown.appendChild(empty)
    } else {
      filteredLanguages.forEach((option, index) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = `${LANGUAGE_OPTION_CLASS}${
          option.value === currentLanguage ? ' current' : ''
        }${index === activeLanguageIndex ? ' active' : ''}`
        button.dataset.language = option.value
        button.textContent = option.value
        button.setAttribute('role', 'option')
        button.setAttribute('aria-selected', String(index === activeLanguageIndex))
        button.addEventListener('mousedown', (event) => {
          event.preventDefault()
        })
        button.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          applyLanguage(option.value)
        })
        dropdown.appendChild(button)
      })
    }
    positionLanguageDropdown()
    updateActiveLanguageOption()
  }

  const getMirrorEntry = (node: HTMLElement): MirrorEntry => {
    const existing = mirrors.get(node)
    if (existing) {
      return existing
    }
    const mirror = document.createElement('pre')
    mirror.className = MIRROR_CLASS
    mirror.setAttribute('aria-hidden', 'true')
    const code = document.createElement('code')
    mirror.appendChild(code)
    layer.appendChild(mirror)
    const entry: MirrorEntry = {
      mirror,
      code,
      language: null,
      source: null,
      visible: false,
      scrollTop: 0,
      lastOpacity: '',
      usedHljs: false,
    }
    mirrors.set(node, entry)
    return entry
  }

  const updateNodeContent = (
    node: HTMLElement,
    entry: MirrorEntry,
    editableCode: HTMLElement | null,
    language: string,
  ): void => {
    const isMermaid = language.toLowerCase() === 'mermaid'
    if (node.classList.contains(MERMAID_CLASS) !== isMermaid) {
      node.classList.toggle(MERMAID_CLASS, isMermaid)
    }

    if (isMermaid) {
      const preview = node.querySelector<HTMLElement>('pre.vditor-ir__preview')
      if (
        preview &&
        !mermaidRequested.has(preview) &&
        preview.querySelector('.language-mermaid:not([data-processed="true"])')
      ) {
        mermaidRequested.add(preview)
        const theme =
          document.documentElement.dataset.theme === 'dark' ? 'dark' : 'classic'
        window.Vditor.mermaidRender?.(preview, '/vditor', theme)
      }
    }

    const className = `hljs${language ? ` language-${language}` : ''}`
    if (entry.code.className !== className) {
      entry.code.className = className
    }
    const source = editableCode?.textContent ?? ''
    const hasHljs = Boolean(window.hljs)
    if (
      entry.language !== language ||
      entry.source !== source ||
      entry.usedHljs !== hasHljs
    ) {
      entry.language = language
      entry.source = source
      entry.usedHljs = hasHljs
      const html = highlightCode(source, language)
      if (entry.code.innerHTML !== html) {
        entry.code.innerHTML = html
      }
    }
  }

  const syncAll = (): void => {
    const nodes = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.vditor-ir__node[data-type="code-block"]',
      ),
    )
    if (activeInfo && !activeInfo.isConnected) {
      const selectionInfo = infoFromSelection()
      let replacement: HTMLElement | null =
        selectionInfo && selectionInfo.isConnected ? selectionInfo : null
      if (!replacement && activeBlockIndex >= 0) {
        replacement =
          nodes[activeBlockIndex]?.querySelector<HTMLElement>(
            '.vditor-ir__marker--info',
          ) ?? null
      }
      if (replacement) {
        activeInfo = replacement
        const query = cleanLanguage(replacement.textContent)
        if (query !== activeQuery) {
          renderLanguageDropdown(replacement, query)
        } else {
          positionLanguageDropdown()
        }
      } else {
        closeLanguageDropdown()
      }
    }
    const activeNodes = new Set(nodes)
    const sourceMode = document.documentElement.classList.contains('source-mode')
    scroller = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
    const scrollTop = scroller?.scrollTop ?? 0
    const containerRect = container.getBoundingClientRect()

    for (const node of nodes) {
      const entry = getMirrorEntry(node)
      const infoElement = node.querySelector<HTMLElement>(
        '.vditor-ir__marker--info',
      )
      const editablePre = node.querySelector<HTMLElement>(
        'pre.vditor-ir__marker--pre',
      )
      const editableCode = editablePre?.querySelector<HTMLElement>('code')
      const language = cleanLanguage(infoElement?.textContent)
      const isMermaid = language.toLowerCase() === 'mermaid'
      updateNodeContent(node, entry, editableCode ?? null, language)

      const mermaidCollapsed =
        isMermaid && !node.classList.contains('vditor-ir__node--expand')
      const preRect =
        sourceMode || !editablePre || mermaidCollapsed
          ? null
          : editablePre.getBoundingClientRect()

      if (!preRect || preRect.width === 0 || preRect.height === 0) {
        entry.visible = false
        entry.mirror.style.display = 'none'
        continue
      }

      const left = preRect.left - containerRect.left
      const top = preRect.top - containerRect.top
      entry.visible = true
      entry.scrollTop = scrollTop
      const mirrorStyle = entry.mirror.style
      mirrorStyle.display = 'block'
      mirrorStyle.left = `${left}px`
      mirrorStyle.top = `${top}px`
      mirrorStyle.width = `${preRect.width}px`
      mirrorStyle.transform = 'translate3d(0, 0, 0)'
      const opacity = getComputedStyle(node).opacity
      if (entry.lastOpacity !== opacity) {
        entry.lastOpacity = opacity
        mirrorStyle.opacity = opacity
      }
    }

    for (const [node, entry] of mirrors) {
      if (!activeNodes.has(node) || !node.isConnected) {
        entry.mirror.remove()
        mirrors.delete(node)
      }
    }
  }

  const syncLayout = (): void => {
    if (!scroller || !scroller.isConnected) {
      scroller = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
    }
    if (!scroller) {
      return
    }
    const scrollTop = scroller.scrollTop
    for (const entry of mirrors.values()) {
      if (!entry.visible) {
        continue
      }
      const delta = entry.scrollTop - scrollTop
      entry.mirror.style.transform = `translate3d(0, ${delta}px, 0)`
    }
  }

  const scheduleSync = (): void => {
    if (scheduled) {
      return
    }
    scheduled = true
    frame = window.requestAnimationFrame(() => {
      scheduled = false
      frame = 0
      syncAll()
    })
  }

  const scheduleLayout = (): void => {
    if (layoutScheduled || scheduled) {
      return
    }
    layoutScheduled = true
    layoutFrame = window.requestAnimationFrame(() => {
      layoutScheduled = false
      layoutFrame = 0
      syncLayout()
    })
  }

  const selectLanguageText = (info: HTMLElement): void => {
    const range = document.createRange()
    range.selectNodeContents(info)
    const selection = window.getSelection()
    if (!selection) {
      return
    }
    selection.removeAllRanges()
    selection.addRange(range)
  }

  const onContainerInput = (): void => {
    scheduleSync()
    if (applyingLanguage) {
      return
    }
    const info = infoFromSelection()
    if (info) {
      renderLanguageDropdown(info, cleanLanguage(info.textContent))
    } else if (!dropdown.hidden) {
      closeLanguageDropdown()
    }
  }

  const onContainerClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null
    const info = target?.closest<HTMLElement>('.vditor-ir__marker--info') ?? null
    if (!info) {
      return
    }
    if (activeInfo === info && !dropdown.hidden) {
      return
    }
    selectLanguageText(info)
    renderLanguageDropdown(info, '')
  }

  const onContainerKeydown = (event: KeyboardEvent): void => {
    if (dropdown.hidden || !activeInfo) {
      return
    }
    const selectionInfo = infoFromSelection()
    if (!selectionInfo) {
      closeLanguageDropdown()
      return
    }
    if (selectionInfo !== activeInfo) {
      activeInfo = selectionInfo
      activeBlockIndex = findBlockIndex(selectionInfo)
      positionLanguageDropdown()
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (filteredLanguages.length === 0) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      activeLanguageIndex =
        (activeLanguageIndex + delta + filteredLanguages.length) %
        filteredLanguages.length
      updateActiveLanguageOption()
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (filteredLanguages.length === 0) {
        closeLanguageDropdown()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      applyLanguage(filteredLanguages[activeLanguageIndex].value)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeLanguageDropdown()
    }
  }

  const onContainerScroll = (): void => {
    scheduleLayout()
    closeLanguageDropdown()
  }

  const onWindowResize = (): void => {
    scheduleSync()
    if (!dropdown.hidden) {
      positionLanguageDropdown()
    }
  }

  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (dropdown.hidden) {
      return
    }
    const target = event.target
    if (target instanceof Node && dropdown.contains(target)) {
      return
    }
    if (activeInfo && target instanceof Node && activeInfo.contains(target)) {
      return
    }
    closeLanguageDropdown()
  }

  const vditorRoot = container.querySelector<HTMLElement>('.vditor') ?? container
  const observer = new MutationObserver(scheduleSync)
  observer.observe(vditorRoot, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  })
  const rootObserver = new MutationObserver(scheduleSync)
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  const resizeObserver = new ResizeObserver(scheduleSync)
  resizeObserver.observe(container)
  container.addEventListener('input', onContainerInput, true)
  container.addEventListener('compositionend', onContainerInput, true)
  container.addEventListener('click', onContainerClick)
  container.addEventListener('keydown', onContainerKeydown, true)
  container.addEventListener('scroll', onContainerScroll, true)
  window.addEventListener('resize', onWindowResize)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  syncAll()

  return () => {
    observer.disconnect()
    rootObserver.disconnect()
    resizeObserver.disconnect()
    container.removeEventListener('input', onContainerInput, true)
    container.removeEventListener('compositionend', onContainerInput, true)
    container.removeEventListener('click', onContainerClick)
    container.removeEventListener('keydown', onContainerKeydown, true)
    container.removeEventListener('scroll', onContainerScroll, true)
    window.removeEventListener('resize', onWindowResize)
    document.removeEventListener('pointerdown', onDocumentPointerDown, true)
    if (frame !== 0) {
      window.cancelAnimationFrame(frame)
    }
    if (layoutFrame !== 0) {
      window.cancelAnimationFrame(layoutFrame)
    }
    layer.remove()
    dropdown.remove()
    mirrors.clear()
  }
}
