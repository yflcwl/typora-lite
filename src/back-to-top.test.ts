// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BACK_TO_TOP_THRESHOLD,
  setupBackToTop,
} from './back-to-top'

function mount() {
  document.body.innerHTML =
    '<div id="editor"><div class="scroller"></div></div><button id="back-to-top" hidden></button>'
  const container = document.getElementById('editor') as HTMLElement
  const scroller = container.querySelector('.scroller') as HTMLElement
  const button = document.getElementById('back-to-top') as HTMLButtonElement
  return { container, scroller, button }
}

function setScrollTop(element: HTMLElement, value: number): void {
  Object.defineProperty(element, 'scrollTop', {
    value,
    writable: true,
    configurable: true,
  })
}

describe('back to top', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('shows after scrolling past the threshold and hides near the top', () => {
    const { container, scroller, button } = mount()
    setScrollTop(scroller, 0)
    const handle = setupBackToTop({
      button,
      container,
      getScroller: () => scroller,
    })
    expect(button.hidden).toBe(true)

    setScrollTop(scroller, BACK_TO_TOP_THRESHOLD - 1)
    scroller.dispatchEvent(new Event('scroll'))
    expect(button.hidden).toBe(true)

    setScrollTop(scroller, BACK_TO_TOP_THRESHOLD)
    scroller.dispatchEvent(new Event('scroll'))
    expect(button.hidden).toBe(false)

    setScrollTop(scroller, 0)
    scroller.dispatchEvent(new Event('scroll'))
    expect(button.hidden).toBe(true)
    handle.dispose()
  })

  it('scrolls the active scroller smoothly to the top on click', () => {
    const { container, scroller, button } = mount()
    setScrollTop(scroller, 500)
    const scrollTo = vi.fn()
    scroller.scrollTo = scrollTo
    const handle = setupBackToTop({
      button,
      container,
      getScroller: () => scroller,
    })
    expect(button.hidden).toBe(false)

    button.click()

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    handle.dispose()
  })

  it('hides when no scroller is available and after dispose', () => {
    const { container, scroller, button } = mount()
    setScrollTop(scroller, 500)
    let active: HTMLElement | null = null
    const handle = setupBackToTop({
      button,
      container,
      getScroller: () => active,
    })
    expect(button.hidden).toBe(true)

    active = scroller
    handle.update()
    expect(button.hidden).toBe(false)

    handle.dispose()
    handle.update()
    scroller.dispatchEvent(new Event('scroll'))
    expect(button.hidden).toBe(false)
  })
})
