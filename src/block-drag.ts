const HANDLE_CLASS = 'block-drag-handle'
const DRAGGING_CLASS = 'block-dragging'
const INDICATOR_CLASS = 'block-drop-indicator'

export interface BlockDragOptions {
  isSourceMode(): boolean
  onChange(): void
}

export function topLevelBlocks(reset: HTMLElement): HTMLElement[] {
  return Array.from(reset.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  )
}

export function countBlocksBeforeY(blocks: HTMLElement[], clientY: number): number {
  let index = 0
  for (const block of blocks) {
    const rect = block.getBoundingClientRect()
    if (clientY >= rect.top + rect.height / 2) {
      index += 1
    }
  }
  return index
}

export function moveBlock(
  reset: HTMLElement,
  source: HTMLElement,
  remaining: HTMLElement[],
  dropIndex: number,
): boolean {
  if (!source.isConnected || source.parentElement !== reset) {
    return false
  }
  const reference = remaining[dropIndex] ?? null
  if (reference === source) {
    return false
  }
  reset.insertBefore(source, reference)
  return true
}

export function setupBlockDragging(
  container: HTMLElement,
  options: BlockDragOptions,
): () => void {
  const handle = document.createElement('button')
  handle.type = 'button'
  handle.className = HANDLE_CLASS
  handle.title = '拖动移动块'
  handle.setAttribute('aria-label', '拖动移动块')
  handle.hidden = true
  handle.innerHTML =
    '<svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">' +
    '<circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/>' +
    '<circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/>' +
    '<circle cx="3" cy="11" r="1.2"/><circle cx="7" cy="11" r="1.2"/>' +
    '</svg>'
  container.appendChild(handle)

  const indicator = document.createElement('div')
  indicator.className = INDICATOR_CLASS
  indicator.hidden = true
  container.appendChild(indicator)

  let activeBlock: HTMLElement | null = null
  let drag: {
    block: HTMLElement
    remaining: HTMLElement[]
    sourceIndex: number
    dropIndex: number
  } | null = null

  const resetElement = (): HTMLElement | null =>
    container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')

  const hideHandle = (): void => {
    handle.hidden = true
    activeBlock = null
  }

  const placeHandle = (block: HTMLElement): void => {
    const editorRect = container.getBoundingClientRect()
    const blockRect = block.getBoundingClientRect()
    const top = blockRect.top - editorRect.top + container.scrollTop + 2
    const left = blockRect.left - editorRect.left - 28
    handle.style.top = `${Math.max(4, top)}px`
    handle.style.left = `${Math.max(4, left)}px`
    handle.hidden = false
    activeBlock = block
  }

  const blockAtPointer = (
    reset: HTMLElement,
    clientX: number,
    clientY: number,
  ): HTMLElement | null => {
    const resetRect = reset.getBoundingClientRect()
    if (clientX < resetRect.left || clientX > resetRect.right) {
      return null
    }
    for (const block of topLevelBlocks(reset)) {
      const rect = block.getBoundingClientRect()
      if (rect.height > 0 && clientY >= rect.top && clientY <= rect.bottom) {
        return block
      }
    }
    return null
  }

  const updateDrop = (clientY: number): void => {
    if (!drag) {
      return
    }
    const { remaining } = drag
    if (remaining.length === 0) {
      indicator.hidden = true
      drag.dropIndex = 0
      return
    }
    const dropIndex = countBlocksBeforeY(remaining, clientY)
    drag.dropIndex = dropIndex
    const editorRect = container.getBoundingClientRect()
    const reference = remaining[dropIndex]
    let top: number
    let left: number
    let width: number
    if (reference) {
      const rect = reference.getBoundingClientRect()
      top = rect.top - editorRect.top + container.scrollTop - 4
      left = rect.left - editorRect.left
      width = rect.width
    } else {
      const rect = remaining[remaining.length - 1].getBoundingClientRect()
      top = rect.bottom - editorRect.top + container.scrollTop + 4
      left = rect.left - editorRect.left
      width = rect.width
    }
    indicator.hidden = false
    indicator.style.top = `${Math.max(0, top)}px`
    indicator.style.left = `${Math.max(0, left)}px`
    indicator.style.width = `${Math.max(0, width)}px`
  }

  const onDragMove = (event: PointerEvent): void => {
    if (!drag) {
      return
    }
    event.preventDefault()
    const editorRect = container.getBoundingClientRect()
    const edge = 44
    if (event.clientY < editorRect.top + edge) {
      container.scrollTop -= 24
    } else if (event.clientY > editorRect.bottom - edge) {
      container.scrollTop += 24
    }
    updateDrop(event.clientY)
  }

  const onDragEnd = (event: PointerEvent): void => {
    if (!drag) {
      return
    }
    const current = drag
    drag = null
    window.removeEventListener('pointermove', onDragMove)
    window.removeEventListener('pointerup', onDragEnd)
    window.removeEventListener('pointercancel', onDragEnd)
    current.block.classList.remove(DRAGGING_CLASS)
    handle.classList.remove('is-dragging')
    indicator.hidden = true
    if (event.type === 'pointerup' && current.dropIndex !== current.sourceIndex) {
      const reset = resetElement()
      if (
        reset &&
        moveBlock(reset, current.block, current.remaining, current.dropIndex)
      ) {
        options.onChange()
      }
    }
    if (current.block.isConnected && !options.isSourceMode()) {
      placeHandle(current.block)
    } else {
      hideHandle()
    }
  }

  const onHandlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || options.isSourceMode()) {
      return
    }
    const reset = resetElement()
    const block = activeBlock
    if (!reset || !block || !block.isConnected) {
      hideHandle()
      return
    }
    const blocks = topLevelBlocks(reset)
    const sourceIndex = blocks.indexOf(block)
    if (sourceIndex < 0) {
      hideHandle()
      return
    }
    event.preventDefault()
    drag = {
      block,
      remaining: blocks.filter((item) => item !== block),
      sourceIndex,
      dropIndex: sourceIndex,
    }
    block.classList.add(DRAGGING_CLASS)
    handle.classList.add('is-dragging')
    window.addEventListener('pointermove', onDragMove)
    window.addEventListener('pointerup', onDragEnd)
    window.addEventListener('pointercancel', onDragEnd)
    updateDrop(event.clientY)
  }

  const onPointerMove = (event: PointerEvent): void => {
    if (drag) {
      return
    }
    if (
      event.target instanceof Node &&
      (handle.contains(event.target) || indicator.contains(event.target))
    ) {
      return
    }
    if (options.isSourceMode()) {
      hideHandle()
      return
    }
    const reset = resetElement()
    if (!reset) {
      hideHandle()
      return
    }
    const block = blockAtPointer(reset, event.clientX, event.clientY)
    if (!block) {
      hideHandle()
      return
    }
    if (block !== activeBlock || handle.hidden) {
      placeHandle(block)
    }
  }

  const onPointerLeave = (): void => {
    if (!drag) {
      hideHandle()
    }
  }

  const onScroll = (): void => {
    if (!drag) {
      hideHandle()
    }
  }

  container.addEventListener('pointermove', onPointerMove)
  container.addEventListener('pointerleave', onPointerLeave)
  container.addEventListener('scroll', onScroll, true)
  handle.addEventListener('pointerdown', onHandlePointerDown)

  return () => {
    if (drag) {
      drag.block.classList.remove(DRAGGING_CLASS)
      drag = null
    }
    window.removeEventListener('pointermove', onDragMove)
    window.removeEventListener('pointerup', onDragEnd)
    window.removeEventListener('pointercancel', onDragEnd)
    container.removeEventListener('pointermove', onPointerMove)
    container.removeEventListener('pointerleave', onPointerLeave)
    container.removeEventListener('scroll', onScroll, true)
    handle.removeEventListener('pointerdown', onHandlePointerDown)
    handle.remove()
    indicator.remove()
  }
}
