// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setupMenuBar, setMenuChecked, MENUS, type MenuCommand } from './menu'

let container: HTMLElement

function mount() {
  document.body.innerHTML = '<div id="menubar"></div>'
  container = document.getElementById('menubar') as HTMLElement
  const onCommand = vi.fn<(command: MenuCommand) => void>()
  setupMenuBar(container, onCommand)
  return { container, onCommand }
}

function labelFor(label: string): HTMLButtonElement {
  const button = Array.from(
    container.querySelectorAll<HTMLButtonElement>('.menubar-label'),
  ).find((element) => element.textContent === label)
  if (!button) {
    throw new Error(`menu label not found: ${label}`)
  }
  return button
}

function dropdownFor(label: string): HTMLElement {
  const labelEl = labelFor(label)
  return labelEl.closest('.menubar-menu')!.querySelector('.menubar-dropdown') as HTMLElement
}

describe('menu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('renders_all_menus_with_access_keys', () => {
    mount()

    const labels = Array.from(container.querySelectorAll<HTMLElement>('.menubar-menu')).map(
      (menu) => ({
        label: menu.querySelector('.menubar-label')?.textContent,
        accessKey: menu.dataset.accessKey,
      }),
    )
    const expected = MENUS.map((menu) => ({
      label: menu.label,
      accessKey: menu.accessKey,
    }))

    expect(labels).toEqual(expected)
  })

  it('clicking_menu_item_emits_command_and_closes', () => {
    const { container, onCommand } = mount()
    labelFor('文件').click()
    expect(dropdownFor('文件').hidden).toBe(false)

    const item = container.querySelector<HTMLButtonElement>('[data-command="file.save"]')!
    item.click()

    expect(onCommand).toHaveBeenCalledWith('file.save')
    expect(dropdownFor('文件').hidden).toBe(true)
  })

  it('menu_item_mousedown_prevents_default', () => {
    const { container } = mount()
    labelFor('文件').click()
    const item = container.querySelector<HTMLButtonElement>('[data-command="file.new"]')!
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    item.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('escape_and_outside_click_close_menu', () => {
    mount()
    labelFor('文件').click()
    expect(dropdownFor('文件').hidden).toBe(false)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(dropdownFor('文件').hidden).toBe(true)

    labelFor('文件').click()
    expect(dropdownFor('文件').hidden).toBe(false)
    document.body.click()
    expect(dropdownFor('文件').hidden).toBe(true)
  })

  it('alt_f_opens_file_menu', () => {
    mount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', altKey: true }))
    expect(dropdownFor('文件').hidden).toBe(false)
  })

  it('format_menu_has_insert_image_item_with_shortcut', () => {
    const { container, onCommand } = mount()
    labelFor('格式').click()
    const item = container.querySelector<HTMLButtonElement>('[data-command="format.image"]')!
    expect(item.textContent).toContain('插入图片…')
    expect(item.textContent).toContain('Ctrl+Shift+I')
    item.click()
    expect(onCommand).toHaveBeenCalledWith('format.image')
  })

  it('set_checked_updates_aria_and_class', () => {
    const { container } = mount()
    const item = container.querySelector<HTMLButtonElement>('[data-command="theme.dark"]')!

    setMenuChecked(container, 'theme.dark', true)
    expect(item.classList.contains('checked')).toBe(true)
    expect(item.getAttribute('aria-checked')).toBe('true')

    setMenuChecked(container, 'theme.dark', false)
    expect(item.classList.contains('checked')).toBe(false)
    expect(item.getAttribute('aria-checked')).toBe('false')
  })
})
