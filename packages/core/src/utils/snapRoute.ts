import type { StoreApi } from 'zustand'
import type { UIStore } from '../store/uiStore'
import type { ElementEditorError } from './errors'
import { fetchRoute, routingError, type FetchRouteOptions } from './routing'

/**
 * Snaps the Route tool's waypoints to roads, for as long as the returned function isn't called:
 * every change of the waypoints (add, take back, cancel, commit) cancels the request before it, so
 * only the answer for the current waypoints lands in `routePreview`. Used by both adapters.
 */
export function snapRouteWaypoints(
  uiStore: Pick<StoreApi<UIStore>, 'getState' | 'subscribe'>,
  /** Read per request; null when routing is off (straight lines). */
  getOptions: () => FetchRouteOptions | null,
  onError: (error: ElementEditorError) => void,
): () => void {
  let request: AbortController | null = null

  const cancel = () => {
    request?.abort()
    request = null
    if (uiStore.getState().routeLoading) uiStore.getState().setRoutePreview(null, false)
  }

  const snap = async (waypoints: [number, number][]) => {
    const { signal } = (request = new AbortController())
    uiStore.getState().setRoutePreview(null, true)
    try {
      const options = getOptions()
      if (!options) throw new Error('routing is off')
      const path = await fetchRoute(waypoints, { ...options, signal })
      if (!signal.aborted) uiStore.getState().setRoutePreview(path, false)
    } catch (err) {
      if (signal.aborted) return
      onError(routingError(err))
      uiStore.getState().setRoutePreview(waypoints, false)
    }
  }

  const unsubscribe = uiStore.subscribe((state, prev) => {
    if (state.routeWaypoints === prev.routeWaypoints) return
    if (state.routeWaypoints.length < 2) { cancel(); return }
    request?.abort()
    void snap(state.routeWaypoints)
  })
  return () => { unsubscribe(); cancel() }
}
