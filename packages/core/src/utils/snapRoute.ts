import type { StoreApi } from 'zustand'
import type { UIStore } from '../store/uiStore'
import { ElementEditorError } from './errors'
import { fetchRoute, routingError, type FetchRouteOptions } from './routing'

/** How long the router may take before the route falls back to straight lines, as for the Picker. */
const TIMEOUT_MS = 15_000

/**
 * Snaps the Route tool's waypoints to roads, for as long as the returned function isn't called:
 * every change of the waypoints (add, take back, cancel, commit) cancels the request before it, so
 * only the answer for the current waypoints lands in `routePreview`. No answer in time counts as a
 * failed request. Used by both adapters.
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
    const current = (request = new AbortController())
    const { signal } = current
    let timer: ReturnType<typeof setTimeout> | undefined
    uiStore.getState().setRoutePreview(null, true)
    try {
      const options = getOptions()
      if (!options) throw new Error('routing is off')
      // Raced, not only aborted: a host's own `fetch` may ignore the signal.
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ElementEditorError('timeout', 'routing', 'No answer from the routing service in time')), TIMEOUT_MS)
      })
      const path = await Promise.race([fetchRoute(waypoints, { ...options, signal }), timeout])
      if (!signal.aborted) uiStore.getState().setRoutePreview(path, false)
    } catch (err) {
      if (signal.aborted) return
      current.abort() // a request that ran out of time stops here
      onError(routingError(err))
      uiStore.getState().setRoutePreview(waypoints, false)
    } finally {
      clearTimeout(timer)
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
