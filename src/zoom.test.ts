import { describe, expect, it, vi } from 'vitest'
import { createZoomController } from './zoom'

describe('zoom controller', () => {
  it('changes zoom in 10 percent steps', async () => {
    const apply = vi.fn()
    const zoom = createZoomController(apply)

    expect(zoom.getScale()).toBe(1)

    await zoom.zoomIn()
    expect(zoom.getScale()).toBeCloseTo(1.1)
    expect(apply).toHaveBeenLastCalledWith(1.1)

    await zoom.zoomOut()
    expect(zoom.getScale()).toBeCloseTo(1)
    expect(apply).toHaveBeenLastCalledWith(1)
  })

  it('clamps zoom between 50 and 200 percent without redundant applies', async () => {
    const apply = vi.fn()
    const zoom = createZoomController(apply)

    for (let index = 0; index < 20; index += 1) {
      await zoom.zoomOut()
    }
    expect(zoom.getScale()).toBe(0.5)
    expect(apply).toHaveBeenLastCalledWith(0.5)
    const callsAtMinimum = apply.mock.calls.length
    await zoom.zoomOut()
    expect(apply).toHaveBeenCalledTimes(callsAtMinimum)

    for (let index = 0; index < 30; index += 1) {
      await zoom.zoomIn()
    }
    expect(zoom.getScale()).toBe(2)
    expect(apply).toHaveBeenLastCalledWith(2)
    const callsAtMaximum = apply.mock.calls.length
    await zoom.zoomIn()
    expect(apply).toHaveBeenCalledTimes(callsAtMaximum)
  })
})
