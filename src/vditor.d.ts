interface VditorInstance {
  getValue(): string
  setValue(markdown: string, clearStack?: boolean): void
  setTheme(theme: 'dark' | 'classic', contentTheme?: string, codeTheme?: string, contentThemePath?: string): void
  focus(): void
  blur(): void
  destroy(): void
  getSelection(): string
  deleteValue(): void
  insertValue(value: string, render?: boolean): void
  insertMD(md: string): void
  getCurrentMode(): 'sv' | 'wysiwyg' | 'ir'
  vditor?: {
    options: {
      typewriterMode?: boolean
    }
  }
}

interface Window {
  Vditor: new (id: string | HTMLElement, options?: Record<string, unknown>) => VditorInstance
}
