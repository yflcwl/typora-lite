import type { UnsavedChoice } from './file-state'

export function askUnsaved(displayName: string): Promise<UnsavedChoice> {
  return new Promise((resolve) => {
    const modal = document.getElementById('unsaved-modal')
    const message = document.getElementById('unsaved-message')
    const saveButton = document.getElementById('unsaved-save')
    const discardButton = document.getElementById('unsaved-discard')
    const cancelButton = document.getElementById('unsaved-cancel')

    if (!modal || !message || !saveButton || !discardButton || !cancelButton) {
      resolve('cancel')
      return
    }

    message.textContent = `“${displayName}”有未保存的更改，是否保存？`
    modal.hidden = false

    const finish = (choice: UnsavedChoice) => {
      modal.hidden = true
      saveButton.removeEventListener('click', onSave)
      discardButton.removeEventListener('click', onDiscard)
      cancelButton.removeEventListener('click', onCancel)
      document.removeEventListener('keydown', onKeydown)
      resolve(choice)
    }

    const onSave = () => finish('save')
    const onDiscard = () => finish('discard')
    const onCancel = () => finish('cancel')
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish('cancel')
      }
    }

    saveButton.addEventListener('click', onSave)
    discardButton.addEventListener('click', onDiscard)
    cancelButton.addEventListener('click', onCancel)
    document.addEventListener('keydown', onKeydown)
  })
}
