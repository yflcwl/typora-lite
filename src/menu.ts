export type MenuCommand =
  | 'file.new'
  | 'file.open'
  | 'file.open-folder'
  | 'file.save'
  | 'file.save-as'
  | 'file.quit'
  | 'edit.undo'
  | 'edit.redo'
  | 'edit.cut'
  | 'edit.copy'
  | 'edit.paste'
  | 'edit.select-all'
  | 'paragraph.h1'
  | 'paragraph.h2'
  | 'paragraph.h3'
  | 'paragraph.h4'
  | 'paragraph.h5'
  | 'paragraph.h6'
  | 'paragraph.p'
  | 'paragraph.quote'
  | 'paragraph.ordered-list'
  | 'paragraph.unordered-list'
  | 'paragraph.task-list'
  | 'paragraph.code-block'
  | 'paragraph.math-block'
  | 'paragraph.table'
  | 'format.bold'
  | 'format.italic'
  | 'format.strike'
  | 'format.inline-code'
  | 'format.link'
  | 'format.image'
  | 'view.source'
  | 'view.focus'
  | 'view.typewriter'
  | 'view.fullscreen'
  | 'view.zoom-in'
  | 'view.zoom-out'
  | 'view.toggle-sidebar'
  | 'view.outline'
  | 'view.files'
  | 'theme.light'
  | 'theme.dark'
  | 'help.about'

export interface MenuItemDefinition {
  label: string
  command?: MenuCommand
  shortcut?: string
  separator?: boolean
}

export interface MenuDefinition {
  label: string
  accessKey: string
  items: MenuItemDefinition[]
}

const SEPARATOR: MenuItemDefinition = { label: '', separator: true }

export const MENUS: MenuDefinition[] = [
  {
    label: '文件',
    accessKey: 'F',
    items: [
      { label: '新建', command: 'file.new', shortcut: 'Ctrl+N' },
      { label: '打开文件', command: 'file.open', shortcut: 'Ctrl+O' },
      { label: '打开文件夹', command: 'file.open-folder', shortcut: 'Ctrl+Shift+O' },
      SEPARATOR,
      { label: '保存', command: 'file.save', shortcut: 'Ctrl+S' },
      { label: '另存为', command: 'file.save-as', shortcut: 'Ctrl+Shift+S' },
      SEPARATOR,
      { label: '退出', command: 'file.quit' },
    ],
  },
  {
    label: '编辑',
    accessKey: 'E',
    items: [
      { label: '撤销', command: 'edit.undo', shortcut: 'Ctrl+Z' },
      { label: '重做', command: 'edit.redo', shortcut: 'Ctrl+Y' },
      SEPARATOR,
      { label: '剪切', command: 'edit.cut', shortcut: 'Ctrl+X' },
      { label: '复制', command: 'edit.copy', shortcut: 'Ctrl+C' },
      { label: '粘贴', command: 'edit.paste', shortcut: 'Ctrl+V' },
      SEPARATOR,
      { label: '全选', command: 'edit.select-all', shortcut: 'Ctrl+A' },
    ],
  },
  {
    label: '段落',
    accessKey: 'P',
    items: [
      { label: '一级标题', command: 'paragraph.h1', shortcut: 'Ctrl+1' },
      { label: '二级标题', command: 'paragraph.h2', shortcut: 'Ctrl+2' },
      { label: '三级标题', command: 'paragraph.h3', shortcut: 'Ctrl+3' },
      { label: '四级标题', command: 'paragraph.h4', shortcut: 'Ctrl+4' },
      { label: '五级标题', command: 'paragraph.h5', shortcut: 'Ctrl+5' },
      { label: '六级标题', command: 'paragraph.h6', shortcut: 'Ctrl+6' },
      { label: '正文', command: 'paragraph.p', shortcut: 'Ctrl+0' },
      SEPARATOR,
      { label: '引用', command: 'paragraph.quote', shortcut: 'Ctrl+Shift+Q' },
      { label: '有序列表', command: 'paragraph.ordered-list', shortcut: 'Ctrl+Shift+[' },
      { label: '无序列表', command: 'paragraph.unordered-list', shortcut: 'Ctrl+Shift+]' },
      { label: '任务列表', command: 'paragraph.task-list', shortcut: 'Ctrl+Shift+X' },
      SEPARATOR,
      { label: '代码块', command: 'paragraph.code-block', shortcut: 'Ctrl+Shift+K' },
      { label: '公式块', command: 'paragraph.math-block', shortcut: 'Ctrl+Shift+M' },
      { label: '表格', command: 'paragraph.table', shortcut: 'Ctrl+T' },
    ],
  },
  {
    label: '格式',
    accessKey: 'O',
    items: [
      { label: '加粗', command: 'format.bold', shortcut: 'Ctrl+B' },
      { label: '斜体', command: 'format.italic', shortcut: 'Ctrl+I' },
      { label: '删除线', command: 'format.strike', shortcut: 'Alt+Shift+5' },
      SEPARATOR,
      { label: '行内代码', command: 'format.inline-code', shortcut: 'Ctrl+Shift+`' },
      { label: '超链接', command: 'format.link', shortcut: 'Ctrl+K' },
      SEPARATOR,
      { label: '插入图片…', command: 'format.image', shortcut: 'Ctrl+Shift+I' },
    ],
  },
  {
    label: '视图',
    accessKey: 'V',
    items: [
      { label: '源代码模式', command: 'view.source', shortcut: 'Ctrl+/' },
      { label: '专注模式', command: 'view.focus', shortcut: 'F8' },
      { label: '打字机模式', command: 'view.typewriter', shortcut: 'F9' },
      { label: '全屏', command: 'view.fullscreen', shortcut: 'F11' },
      SEPARATOR,
      { label: '放大页面', command: 'view.zoom-in', shortcut: 'Ctrl+Shift++' },
      { label: '缩小页面', command: 'view.zoom-out', shortcut: 'Ctrl+Shift+-' },
      SEPARATOR,
      { label: '切换侧边栏', command: 'view.toggle-sidebar', shortcut: 'Ctrl+Shift+L' },
      { label: '大纲', command: 'view.outline', shortcut: 'Ctrl+Shift+1' },
      SEPARATOR,
      { label: '文件树', command: 'view.files', shortcut: 'Ctrl+Shift+3' },
    ],
  },
  {
    label: '主题',
    accessKey: 'T',
    items: [
      { label: '浅色主题', command: 'theme.light' },
      { label: '深色主题', command: 'theme.dark' },
    ],
  },
  {
    label: '帮助',
    accessKey: 'H',
    items: [{ label: '关于 Typora Lite', command: 'help.about' }],
  },
]

export function setupMenuBar(
  container: HTMLElement,
  onCommand: (command: MenuCommand) => void,
): void {
  container.replaceChildren()

  const menuElements: HTMLElement[] = []
  const dropdowns = new Map<HTMLElement, HTMLElement>()

  const closeAll = () => {
    for (const menuEl of menuElements) {
      menuEl.classList.remove('open')
      const dropdown = dropdowns.get(menuEl)
      if (dropdown) {
        dropdown.hidden = true
      }
    }
  }

  const openMenu = (menuEl: HTMLElement) => {
    closeAll()
    menuEl.classList.add('open')
    const dropdown = dropdowns.get(menuEl)
    if (dropdown) {
      dropdown.hidden = false
    }
  }

  for (const menu of MENUS) {
    const menuEl = document.createElement('div')
    menuEl.className = 'menubar-menu'
    menuEl.dataset.accessKey = menu.accessKey

    const label = document.createElement('button')
    label.type = 'button'
    label.className = 'menubar-label'
    label.textContent = menu.label
    label.title = `Alt+${menu.accessKey}`
    label.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    label.addEventListener('click', (event) => {
      event.stopPropagation()
      if (menuEl.classList.contains('open')) {
        closeAll()
      } else {
        openMenu(menuEl)
      }
    })

    const dropdown = document.createElement('div')
    dropdown.className = 'menubar-dropdown'
    dropdown.hidden = true

    for (const item of menu.items) {
      if (item.separator) {
        const separator = document.createElement('div')
        separator.className = 'menubar-separator'
        dropdown.appendChild(separator)
        continue
      }

      const itemButton = document.createElement('button')
      itemButton.type = 'button'
      itemButton.className = 'menubar-item'
      if (item.command) {
        itemButton.dataset.command = item.command
        itemButton.setAttribute('aria-checked', 'false')
      }

      const itemLabel = document.createElement('span')
      itemLabel.className = 'menubar-item-label'
      itemLabel.textContent = item.label
      itemButton.appendChild(itemLabel)

      if (item.shortcut) {
        const shortcut = document.createElement('span')
        shortcut.className = 'shortcut'
        shortcut.textContent = item.shortcut
        itemButton.appendChild(shortcut)
      }

      itemButton.addEventListener('mousedown', (event) => {
        event.preventDefault()
      })
      itemButton.addEventListener('click', (event) => {
        event.stopPropagation()
        closeAll()
        if (item.command) {
          onCommand(item.command)
        }
      })

      dropdown.appendChild(itemButton)
    }

    menuEl.appendChild(label)
    menuEl.appendChild(dropdown)
    container.appendChild(menuEl)
    menuElements.push(menuEl)
    dropdowns.set(menuEl, dropdown)
  }

  const findMenu = (accessKey: string): HTMLElement | undefined =>
    menuElements.find((menuEl) => menuEl.dataset.accessKey === accessKey)

  document.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Node) || !container.contains(target)) {
      closeAll()
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAll()
      return
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      const menuEl = findMenu(event.key.toUpperCase())
      if (menuEl) {
        event.preventDefault()
        openMenu(menuEl)
      }
    }
  })
}

export function setMenuChecked(
  container: HTMLElement,
  command: MenuCommand,
  checked: boolean,
): void {
  container
    .querySelectorAll<HTMLElement>(`[data-command="${command}"]`)
    .forEach((element) => {
      element.classList.toggle('checked', checked)
      element.setAttribute('aria-checked', String(checked))
    })
}
