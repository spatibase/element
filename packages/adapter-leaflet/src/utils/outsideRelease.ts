import type { Map as LMap } from 'leaflet'

/**
 * Leaflet hears `mouseup` only inside its container, so a drag released over a panel, the
 * toolbar or outside the map never ended. Hands that release to the map's own `mouseup`
 * listeners (feature drags, freehand, rectangle, circle). Returns the cleanup.
 */
export function forwardOutsideRelease(map: LMap): () => void {
  const container = map.getContainer()
  const win = container.ownerDocument.defaultView ?? window
  let pressed = false
  const onDown = () => { pressed = true }
  const onUp = (ev: MouseEvent) => {
    if (!pressed) return
    pressed = false
    if (ev.composedPath().includes(container)) return // the map got it itself
    const containerPoint = map.mouseEventToContainerPoint(ev)
    map.fire('mouseup', {
      latlng: map.containerPointToLatLng(containerPoint),
      layerPoint: map.containerPointToLayerPoint(containerPoint),
      containerPoint,
      originalEvent: ev,
    })
  }
  container.addEventListener('mousedown', onDown, true)
  win.addEventListener('mouseup', onUp, true)
  return () => {
    container.removeEventListener('mousedown', onDown, true)
    win.removeEventListener('mouseup', onUp, true)
  }
}
