import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * MapLibre fires `mouseup` only for a release over the map, so a drag released over a panel,
 * the toolbar or outside the map never ended and the shape stuck to the pointer. Hands that
 * release to the map's `mouseup` listeners (feature drags, freehand, rectangle, circle).
 * Returns the cleanup.
 */
export function forwardOutsideRelease(map: MapLibreMap): () => void {
  const container = map.getCanvasContainer()
  const win = container.ownerDocument.defaultView ?? window
  let pressed = false
  const onDown = () => { pressed = true }
  const onUp = (ev: MouseEvent) => {
    if (!pressed) return
    pressed = false
    if (ev.composedPath().includes(container)) return // the map got it itself
    const rect = container.getBoundingClientRect()
    const lngLat = map.unproject([ev.clientX - rect.left, ev.clientY - rect.top])
    map.fire('mouseup', { point: map.project(lngLat), lngLat, originalEvent: ev })
  }
  container.addEventListener('mousedown', onDown, true)
  win.addEventListener('mouseup', onUp, true)
  return () => {
    container.removeEventListener('mousedown', onDown, true)
    win.removeEventListener('mouseup', onUp, true)
  }
}
