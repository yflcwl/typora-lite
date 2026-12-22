export const BACK_TO_TOP_THRESHOLD = 200

export interface BackToTopHandle {
  update(): void
  dispose(): void
}

export interface BackToTopOptions {
  button: HTMLButtonElement
  container: HTMLElement
  getScroller: () => HTMLElement | null
}

export function setupBackToTop(options: BackToTopOptions): BackToTopHandle {
  const { button, container, getScroller } = options

  const update = (): void => {
    const scroller = getScroller()
    button.hidden = !scroller || scroller.scrollTop < BACK_TO_TOP_THRESHOLD
  }

  const onClick = (): void => {
    const scroller = getScroller()
    if (!scroller) {
      return
    }
    scroller.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onResize = (): void => update()

  container.addEventListener('scroll', onResize, true)
  window.addEventListener('resize', onResize)
  button.addEventListener('click', onClick)
  update()

  return {
    update,
    dispose: () => {
      container.removeEventListener('scroll', onResize, true)
      window.removeEventListener('resize', onResize)
      button.removeEventListener('click', onClick)
    },
  }
}
