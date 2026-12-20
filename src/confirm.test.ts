// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { askUnsaved } from './confirm'

function mountModal() {
  document.body.innerHTML = `
    <div id="unsaved-modal" class="modal-backdrop" hidden>
      <div class="modal">
        <h2>未保存的更改</h2>
        <p id="unsaved-message">当前文档有未保存的更改，是否保存？</p>
        <div class="modal-actions">
          <button id="unsaved-cancel" type="button">取消</button>
          <button id="unsaved-discard" type="button">不保存</button>
          <button id="unsaved-save" type="button">保存</button>
        </div>
      </div>
    </div>
  `
}

describe('askUnsaved', () => {
  beforeEach(() => {
    mountModal()
  })

  it('ask_unsaved_resolves_each_choice', async () => {
    const cases = [
      ['unsaved-save', 'save'],
      ['unsaved-discard', 'discard'],
      ['unsaved-cancel', 'cancel'],
    ] as const

    for (const [buttonId, expected] of cases) {
      const modal = document.getElementById('unsaved-modal') as HTMLDivElement
      const message = document.getElementById('unsaved-message') as HTMLParagraphElement
      const promise = askUnsaved('日记.md')

      expect(modal.hidden).toBe(false)
      expect(message.textContent).toBe('“日记.md”有未保存的更改，是否保存？')

      document.getElementById(buttonId)!.click()

      await expect(promise).resolves.toBe(expected)
      expect(modal.hidden).toBe(true)
    }
  })

  it('escape_resolves_cancel', async () => {
    const modal = document.getElementById('unsaved-modal') as HTMLDivElement
    const promise = askUnsaved('未命名')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    await expect(promise).resolves.toBe('cancel')
    expect(modal.hidden).toBe(true)
  })
})
