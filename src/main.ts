import './styles.css'
import { createEditor, type EditorTheme } from './editor'

function loadTheme(): EditorTheme {
  try {
    return localStorage.getItem('typora-lite:theme') === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

const theme = loadTheme()
document.documentElement.dataset.theme = theme

const container = document.getElementById('editor')
if (!container) {
  throw new Error('Editor container not found')
}

createEditor(container, theme, { onInput: () => {} })
