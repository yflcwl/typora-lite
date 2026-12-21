// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { askTableSize, isTableDialogOpen } from './table-dialog'

function mountModal(): void {
  document.body.innerHTML = `
    <div id="table-modal" class="modal-backdrop" hidden>
      <div class="modal">
        <h2>插入表格</h2>
        <div class="table-form">
          <label class="table-field">行数<input id="table-rows" type="number" min="1" max="50" value="3"></label>
          <label class="table-field">列数<input id="table-cols" type="number" min="1" max="50" value="3"></label>
        </div>
        <p id="table-error" class="modal-error" hidden></p>
        <div class="modal-actions">
          <button id="table-cancel" type="button">取消</button>
          <button id="table-confirm" type="button">确定</button>
        </div>
      </div>
    </div>
  `
}

describe('askTableSize', () => {
  beforeEach(() => {
    mountModal()
  })

  it('confirms_selected_rows_and_columns', async () => {
    const promise = askTableSize()
    const modal = document.getElementById('table-modal') as HTMLElement
    expect(modal.hidden).toBe(false)
    ;(document.getElementById('table-rows') as HTMLInputElement).value = '2'
    ;(document.getElementById('table-cols') as HTMLInputElement).value = '4'
    document.getElementById('table-confirm')!.click()
    await expect(promise).resolves.toEqual({ rows: 2, cols: 4 })
    expect(modal.hidden).toBe(true)
  })

  it('rejects_invalid_size_and_keeps_dialog_open', async () => {
    const promise = askTableSize()
    const modal = document.getElementById('table-modal') as HTMLElement
    ;(document.getElementById('table-rows') as HTMLInputElement).value = '0'
    document.getElementById('table-confirm')!.click()
    expect(modal.hidden).toBe(false)
    expect((document.getElementById('table-error') as HTMLElement).hidden).toBe(false)
    ;(document.getElementById('table-rows') as HTMLInputElement).value = '2'
    ;(document.getElementById('table-cols') as HTMLInputElement).value = '51'
    document.getElementById('table-confirm')!.click()
    expect(modal.hidden).toBe(false)
    ;(document.getElementById('table-cols') as HTMLInputElement).value = '2'
    document.getElementById('table-confirm')!.click()
    await expect(promise).resolves.toEqual({ rows: 2, cols: 2 })
  })

  it('cancels_with_escape_cancel_button_and_backdrop', async () => {
    const first = askTableSize()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await expect(first).resolves.toBeNull()

    const second = askTableSize()
    document.getElementById('table-cancel')!.click()
    await expect(second).resolves.toBeNull()

    const third = askTableSize()
    const modal = document.getElementById('table-modal') as HTMLElement
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await expect(third).resolves.toBeNull()
  })

  it('confirms_with_enter_and_reports_open_state', async () => {
    const promise = askTableSize()
    expect(isTableDialogOpen()).toBe(true)
    document.getElementById('table-rows')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    await expect(promise).resolves.toEqual({ rows: 3, cols: 3 })
    expect(isTableDialogOpen()).toBe(false)
  })

  it('selects_default_value_and_restores_focus_on_cancel', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const selectSpy = vi.spyOn(HTMLInputElement.prototype, 'select')
    const promise = askTableSize()
    const rowsInput = document.getElementById('table-rows') as HTMLInputElement
    expect(document.activeElement).toBe(rowsInput)
    expect(selectSpy).toHaveBeenCalled()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await expect(promise).resolves.toBeNull()
    expect(document.activeElement).toBe(outside)
    selectSpy.mockRestore()
    outside.remove()
  })

  it('resets_inputs_on_next_open', async () => {
    const first = askTableSize()
    ;(document.getElementById('table-rows') as HTMLInputElement).value = '5'
    ;(document.getElementById('table-cols') as HTMLInputElement).value = '6'
    document.getElementById('table-confirm')!.click()
    await expect(first).resolves.toEqual({ rows: 5, cols: 6 })

    const second = askTableSize()
    expect((document.getElementById('table-rows') as HTMLInputElement).value).toBe('3')
    expect((document.getElementById('table-cols') as HTMLInputElement).value).toBe('3')
    document.getElementById('table-cancel')!.click()
    await expect(second).resolves.toBeNull()
  })
})
