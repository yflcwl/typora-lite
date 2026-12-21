export interface TableSize {
  rows: number
  cols: number
}

let activePromise: Promise<TableSize | null> | null = null

function parseSize(value: string): number | null {
  if (value.trim() === '') {
    return null
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
    return null
  }
  return parsed
}

export function isTableDialogOpen(): boolean {
  const modal = document.getElementById('table-modal')
  return Boolean(modal && !modal.hidden)
}

export function askTableSize(): Promise<TableSize | null> {
  if (activePromise) {
    return activePromise
  }
  const modal = document.getElementById('table-modal')
  const rowsInput = document.getElementById('table-rows') as HTMLInputElement | null
  const colsInput = document.getElementById('table-cols') as HTMLInputElement | null
  const errorEl = document.getElementById('table-error')
  const confirmButton = document.getElementById('table-confirm')
  const cancelButton = document.getElementById('table-cancel')
  if (!modal || !rowsInput || !colsInput || !errorEl || !confirmButton || !cancelButton) {
    return Promise.resolve(null)
  }

  const previousFocus =
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null

  const promise = new Promise<TableSize | null>((resolve) => {
    rowsInput.value = '3'
    colsInput.value = '3'
    errorEl.hidden = true
    errorEl.textContent = ''
    modal.hidden = false
    rowsInput.focus()
    rowsInput.select()

    const finish = (size: TableSize | null): void => {
      modal.hidden = true
      errorEl.hidden = true
      confirmButton.removeEventListener('click', onConfirm)
      cancelButton.removeEventListener('click', onCancel)
      modal.removeEventListener('click', onBackdrop)
      document.removeEventListener('keydown', onKeydown)
      if (size === null && previousFocus && previousFocus.isConnected) {
        previousFocus.focus()
      }
      activePromise = null
      resolve(size)
    }

    const onConfirm = (): void => {
      const rows = parseSize(rowsInput.value)
      const cols = parseSize(colsInput.value)
      if (rows === null || cols === null) {
        errorEl.textContent = '请输入 1-50 的整数'
        errorEl.hidden = false
        if (rows === null) {
          rowsInput.focus()
        } else {
          colsInput.focus()
        }
        return
      }
      finish({ rows, cols })
    }

    const onCancel = (): void => finish(null)
    const onBackdrop = (event: MouseEvent): void => {
      if (event.target === modal) {
        finish(null)
      }
    }
    const onKeydown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(null)
        return
      }
      if (event.key === 'Enter' && (event.target === rowsInput || event.target === colsInput)) {
        event.preventDefault()
        onConfirm()
      }
    }

    confirmButton.addEventListener('click', onConfirm)
    cancelButton.addEventListener('click', onCancel)
    modal.addEventListener('click', onBackdrop)
    document.addEventListener('keydown', onKeydown)
  })
  activePromise = promise
  return promise
}
