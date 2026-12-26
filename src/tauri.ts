import { invoke } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager'
import type { FileGateway } from './files'
import type { ImageGateway } from './images'
import type { DirEntry } from './tree'

const MARKDOWN_FILTERS = [{ name: 'Markdown', extensions: ['md', 'markdown'] }]

function normalizeSelection(value: string | string[] | null): string | null {
  return typeof value === 'string' ? value : null
}

export const tauriGateway: FileGateway = {
  read: (path) => invoke<string>('read_markdown_file', { path }),
  write: (path, content) => invoke<void>('write_markdown_file', { path, content }),
  chooseFile: async () =>
    normalizeSelection(
      await open({
        multiple: false,
        directory: false,
        filters: MARKDOWN_FILTERS,
      }),
    ),
  chooseSavePath: async (defaultPath) =>
    normalizeSelection(
      await save({
        defaultPath,
        filters: MARKDOWN_FILTERS,
      }),
    ),
}

export async function chooseFolder(): Promise<string | null> {
  return normalizeSelection(
    await open({
      multiple: false,
      directory: true,
    }),
  )
}

export async function listDirectory(path: string): Promise<DirEntry[]> {
  return invoke<DirEntry[]>('list_directory', { path })
}

export async function renamePath(source: string, newName: string): Promise<string> {
  return invoke<string>('rename_path', { source, newName })
}

export async function movePath(source: string, targetDir: string): Promise<string> {
  return invoke<string>('move_path', { source, targetDir })
}

export async function deletePath(path: string): Promise<void> {
  await invoke<void>('delete_path', { path })
}

export async function createDirectory(parent: string, name: string): Promise<string> {
  return invoke<string>('create_directory', { parent, name })
}

export async function getStartupFile(): Promise<string | null> {
  return invoke<string | null>('get_startup_file')
}

export async function readClipboardText(): Promise<string> {
  return readText()
}

export async function writeClipboardText(text: string): Promise<void> {
  await writeText(text)
}

export async function setWebviewZoom(scale: number): Promise<void> {
  await getCurrentWebview().setZoom(scale)
}

export const imageGateway: ImageGateway = {
  saveImage: (documentPath, fileName, bytes) =>
    invoke<string>('save_image', bytes, {
      headers: {
        'x-document-path': encodeURIComponent(documentPath),
        'x-file-name': encodeURIComponent(fileName),
      },
    }),
  readImage: (documentPath, imageSrc) =>
    invoke<ArrayBuffer>('read_image_file', { documentPath, imageSrc }),
}
