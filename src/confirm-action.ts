export interface ConfirmActionOptions {
  title: string
  message: string
  confirmLabel?: string
}

export function isConfirmDialogOpen(): boolean {
  const modal = document.getElementById('confirm-modal')
  return modal !== null && !modal.hidden
}

export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal')
    const title = document.getElementById('confirm-title')
    const message = document.getElementById('confirm-message')
    const okButton = document.getElementById('confirm-ok') as HTMLButtonElement | null
    const cancelButton = document.getElementById('confirm-cancel') as HTMLButtonElement | null

    if (!modal || !title || !message || !okButton || !cancelButton || !modal.hidden) {
      resolve(false)
      return
    }

    const previousFocus =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null

    title.textContent = options.title
    message.textContent = options.message
    okButton.textContent = options.confirmLabel ?? '确定'
    modal.hidden = false
    cancelButton.focus()

    let finished = false
    const finish = (result: boolean): void => {
      if (finished) {
        return
      }
      finished = true
      modal.hidden = true
      okButton.removeEventListener('click', onConfirm)
      cancelButton.removeEventListener('click', onCancel)
      modal.removeEventListener('click', onBackdrop)
      document.removeEventListener('keydown', onKeydown)
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus()
      }
      resolve(result)
    }
    const onConfirm = (): void => finish(true)
    const onCancel = (): void => finish(false)
    const onBackdrop = (event: MouseEvent): void => {
      if (event.target === modal) {
        finish(false)
      }
    }
    const onKeydown = (event: KeyboardEvent): void => {
      if (event.isComposing) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        finish(false)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        finish(document.activeElement === cancelButton ? false : true)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        event.stopPropagation()
        if (document.activeElement === cancelButton) {
          okButton.focus()
        } else {
          cancelButton.focus()
        }
      }
    }

    okButton.addEventListener('click', onConfirm)
    cancelButton.addEventListener('click', onCancel)
    modal.addEventListener('click', onBackdrop)
    document.addEventListener('keydown', onKeydown)
  })
}
