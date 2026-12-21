const MIRROR_CLASS = 'typora-code-mirror'
const LAYER_CLASS = 'typora-code-mirror-layer'
const MERMAID_CLASS = 'typora-code-mermaid'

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

export function setupCodeBlockEnhancements(container: HTMLElement): () => void {
  const layer = document.createElement('div')
  layer.className = LAYER_CLASS
  layer.setAttribute('aria-hidden', 'true')
  container.appendChild(layer)

  const mirrors = new Map<HTMLElement, HTMLPreElement>()
  const mermaidRequested = new WeakSet<Element>()
  let scheduled = false
  let frame = 0

  const updateNode = (node: HTMLElement): void => {
    const infoElement = node.querySelector<HTMLElement>('.vditor-ir__marker--info')
    const editablePre = node.querySelector<HTMLElement>(
      'pre.vditor-ir__marker--pre',
    )
    const editableCode = editablePre?.querySelector<HTMLElement>('code')
    const language = cleanLanguage(infoElement?.textContent)
    const isMermaid = language.toLowerCase() === 'mermaid'
    node.classList.toggle(MERMAID_CLASS, isMermaid)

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

    let mirror = mirrors.get(node)
    if (!mirror) {
      mirror = document.createElement('pre')
      mirror.className = MIRROR_CLASS
      mirror.setAttribute('aria-hidden', 'true')
      mirror.appendChild(document.createElement('code'))
      layer.appendChild(mirror)
      mirrors.set(node, mirror)
    }

    const mirrorCode = mirror.querySelector('code')
    if (!mirrorCode) {
      return
    }
    mirrorCode.className = `hljs${language ? ` language-${language}` : ''}`
    const source = editableCode?.textContent ?? ''
    const html = highlightCode(source, language)
    if (mirrorCode.innerHTML !== html) {
      mirrorCode.innerHTML = html
    }

    if (
      !editablePre ||
      document.documentElement.classList.contains('source-mode')
    ) {
      mirror.style.display = 'none'
      return
    }
    const preRect = editablePre.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    const mermaidCollapsed =
      isMermaid && !node.classList.contains('vditor-ir__node--expand')
    if (preRect.width === 0 || preRect.height === 0 || mermaidCollapsed) {
      mirror.style.display = 'none'
      return
    }
    mirror.style.display = 'block'
    mirror.style.left = `${preRect.left - containerRect.left}px`
    mirror.style.top = `${preRect.top - containerRect.top}px`
    mirror.style.width = `${preRect.width}px`
    mirror.style.opacity = getComputedStyle(node).opacity
  }

  const syncAll = (): void => {
    const nodes = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.vditor-ir__node[data-type="code-block"]',
      ),
    )
    const activeNodes = new Set(nodes)
    nodes.forEach(updateNode)
    for (const [node, mirror] of mirrors) {
      if (!activeNodes.has(node) || !node.isConnected) {
        mirror.remove()
        mirrors.delete(node)
      }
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
  container.addEventListener('input', scheduleSync, true)
  container.addEventListener('compositionend', scheduleSync, true)
  container.addEventListener('scroll', scheduleSync, true)
  window.addEventListener('resize', scheduleSync)
  syncAll()

  return () => {
    observer.disconnect()
    rootObserver.disconnect()
    resizeObserver.disconnect()
    container.removeEventListener('input', scheduleSync, true)
    container.removeEventListener('compositionend', scheduleSync, true)
    container.removeEventListener('scroll', scheduleSync, true)
    window.removeEventListener('resize', scheduleSync)
    if (frame !== 0) {
      window.cancelAnimationFrame(frame)
    }
    layer.remove()
    mirrors.clear()
  }
}
