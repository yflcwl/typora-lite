/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('tauri security config', () => {
  it('restricts_images_to_self_data_blob', () => {
    const config = JSON.parse(
      readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
    ) as {
      app?: { security?: { csp?: string | null } }
    }
    const csp = config.app?.security?.csp ?? ''

    expect(csp).toContain("img-src 'self' data: blob:")
    expect(csp).not.toContain('img-src *')
  })
})
