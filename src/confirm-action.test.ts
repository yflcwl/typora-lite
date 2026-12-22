// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { confirmAction, isConfirmDialogOpen } from './confirm-action'

function mountModal(): HTMLElement {
  document.body.innerHTML = `
    <div id="confirm-modal" class="modal-backdrop" hidden>
      <div class="modal">
        <h2 id="confirm-title"></h2>
        <p id="confirm-message"></p>
        <div class="modal-actions">
          <button id="confirm-cancel" type="button">取消</button>
          <button id="confirm-ok" type="button">删除</button>
        </div>
      </div>
    </div>
  `
  return document.getElementById('confirm-modal') as HTMLElement
}

describe('confirmAction', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('shows title_message_and_label_then_resolves_true_on_confirm', async () => {
    const modal = mountModal()
    const promise = confirmAction({
      title: '删除确认',
      message: '确定删除文件“a.md”？',
      confirmLabel: '删除',
    })

    expect(modal.hidden).toBe(false)
    expect(isConfirmDialogOpen()).toBe(true)
    expect(document.getElementById('confirm-title')?.textContent).toBe('删除确认')
    expect(document.getElementById('confirm-message')?.textContent).toBe('确定删除文件“a.md”？')
    expect(document.getElementById('confirm-ok')?.textContent).toBe('删除')
    expect(document.activeElement).toBe(document.getElementById('confirm-cancel'))

    ;(document.getElementById('confirm-ok') as HTMLButtonElement).click()
    await expect(promise).resolves.toBe(true)
    expect(modal.hidden).toBe(true)
    expect(isConfirmDialogOpen()).toBe(false)
  })

  it('resolves_false_on_cancel_escape_and_backdrop', async () => {
    const modal = mountModal()

    let promise = confirmAction({ title: 't', message: 'm' })
    ;(document.getElementById('confirm-cancel') as HTMLButtonElement).click()
    await expect(promise).resolves.toBe(false)

    promise = confirmAction({ title: 't', message: 'm' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await expect(promise).resolves.toBe(false)

    promise = confirmAction({ title: 't', message: 'm' })
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await expect(promise).resolves.toBe(false)
    expect(modal.hidden).toBe(true)
  })

  it('supports_enter_on_cancel_and_confirm_and_restores_focus', async () => {
    const modal = mountModal()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()

    let promise = confirmAction({ title: 't', message: 'm' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await expect(promise).resolves.toBe(false)
    expect(document.activeElement).toBe(outside)

    promise = confirmAction({ title: 't', message: 'm' })
    ;(document.getElementById('confirm-ok') as HTMLButtonElement).focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await expect(promise).resolves.toBe(true)
    expect(modal.hidden).toBe(true)
    expect(document.activeElement).toBe(outside)
  })

  it('traps_tab_focus_inside_the_dialog', async () => {
    mountModal()
    const promise = confirmAction({ title: 't', message: 'm' })
    const cancel = document.getElementById('confirm-cancel') as HTMLButtonElement
    const ok = document.getElementById('confirm-ok') as HTMLButtonElement
    expect(document.activeElement).toBe(cancel)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(ok)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(cancel)

    cancel.click()
    await expect(promise).resolves.toBe(false)
  })

  it('ignores_clicks_inside_modal_and_returns_false_when_missing_dom', async () => {
    const modal = mountModal()
    const promise = confirmAction({ title: 't', message: 'm' })
    modal.querySelector('.modal')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(modal.hidden).toBe(false)
    ;(document.getElementById('confirm-cancel') as HTMLButtonElement).click()
    await expect(promise).resolves.toBe(false)

    document.body.innerHTML = ''
    await expect(confirmAction({ title: 't', message: 'm' })).resolves.toBe(false)
  })
})
