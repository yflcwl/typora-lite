const MIN_ZOOM_PERCENT = 50
const MAX_ZOOM_PERCENT = 200
const ZOOM_STEP_PERCENT = 10

export interface ZoomController {
  getScale(): number
  zoomIn(): Promise<void>
  zoomOut(): Promise<void>
}

export function createZoomController(
  applyZoom: (scale: number) => Promise<void> | void,
): ZoomController {
  let percent = 100

  const apply = async (nextPercent: number): Promise<void> => {
    const clamped = Math.max(
      MIN_ZOOM_PERCENT,
      Math.min(MAX_ZOOM_PERCENT, nextPercent),
    )
    if (clamped === percent) {
      return
    }
    percent = clamped
    await applyZoom(percent / 100)
  }

  return {
    getScale: () => percent / 100,
    zoomIn: () => apply(percent + ZOOM_STEP_PERCENT),
    zoomOut: () => apply(percent - ZOOM_STEP_PERCENT),
  }
}
