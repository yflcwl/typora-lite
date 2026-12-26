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
    lute?: {
      SetYamlFrontMatter?(enabled: boolean): void
      Md2VditorIRDOM?(markdown: string): string
      SpinVditorIRDOM?(html: string): string
    }
  }
}

interface HljsInstance {
  getLanguage(language: string): { aliases?: string[] } | undefined
  listLanguages(): string[]
  highlight(
    code: string,
    options: { language: string; ignoreIllegals?: boolean },
  ): { value: string }
  highlightAuto(code: string): { value: string }
}

interface VditorGlobal {
  new (id: string | HTMLElement, options?: Record<string, unknown>): VditorInstance
  mermaidRender?(
    element?: Element | Document,
    cdn?: string,
    theme?: 'classic' | 'dark',
  ): void
}

interface Window {
  Vditor: VditorGlobal
  hljs: HljsInstance
}
