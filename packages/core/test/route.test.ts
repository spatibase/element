/**
 * The Route tool: road snapping follows the waypoints (a late answer never replaces a newer one),
 * and finishing a route waits for its last answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import { createUIStore } from '../src/store/uiStore'
import { snapRouteWaypoints } from '../src/utils/snapRoute'

type Pt = [number, number]
const A: Pt = [0, 0], B: Pt = [1, 0], C: Pt = [2, 0]

/** A route through `via` that is recognisably snapped (an extra point between each two waypoints). */
const snapped = (via: Pt[]) => via.flatMap((p, i) => (i ? [[p[0] - 0.5, 0.1], p] : [p]))

let stop = () => {}
afterEach(() => stop())

function setup({ ignoreAbort = false } = {}) {
  const data = createDataStore()
  const ui = createUIStore(data)
  const requests: { via: Pt[]; signal: AbortSignal; answer: () => Promise<void>; fail: () => Promise<void> }[] = []
  const settle = () => new Promise<void>((r) => setTimeout(r))
  const fetchStub = (url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const via = new URL(url).pathname.split('/').pop()!.split(';').map((p) => p.split(',').map(Number) as Pt)
    const signal = init.signal!
    if (!ignoreAbort) signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    requests.push({
      via, signal,
      answer: () => { resolve(new Response(JSON.stringify({ routes: [{ geometry: { coordinates: snapped(via) } }] }))); return settle() },
      fail: () => { reject(new TypeError('Failed to fetch')); return settle() },
    })
  })
  const onError = vi.fn()
  stop = snapRouteWaypoints(ui, () => ({ url: 'https://osrm.example/route/v1/foot', fetch: fetchStub as unknown as typeof fetch }), onError)
  ui.getState().setEditingMode('draw-route')
  const s = () => ui.getState()
  const routes = () => data.getState().features.map((f) => (f.geometry as GeoJSON.LineString).coordinates)
  return { data, s, requests, routes, onError }
}

describe('snapping follows the waypoints', () => {
  it('an older answer that arrives last does not replace the newer route', async () => {
    const { s, requests } = setup({ ignoreAbort: true })
    s().addRouteWaypoint(A); s().addRouteWaypoint(B); s().addRouteWaypoint(C)
    await requests[1].answer()
    await requests[0].answer()
    expect(requests[0].signal.aborted).toBe(true)
    expect(s().routePreview).toEqual(snapped([A, B, C]))
  })

  it('taking back a waypoint snaps the rest again', async () => {
    const { s, requests } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B); s().addRouteWaypoint(C)
    await requests[1].answer()
    s().removeLastRouteWaypoint()
    expect(s().routeLoading).toBe(true)
    await requests[2].answer()
    expect(requests[2].via).toEqual([A, B])
    expect(s().routePreview).toEqual(snapped([A, B]))
  })

  it('taking back to one waypoint, or cancelling, ends the request without an error', async () => {
    const { s, requests, onError } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().removeLastRouteWaypoint()
    expect(requests[0].signal.aborted).toBe(true)
    expect(s()).toMatchObject({ routeLoading: false, routePreview: null })
    s().addRouteWaypoint(C)
    s().cancelDrawing()
    await new Promise((r) => setTimeout(r))
    expect(s()).toMatchObject({ routeLoading: false, routePreview: null, routeWaypoints: [] })
    expect(onError).not.toHaveBeenCalled()
  })

  it('a failed request reports the error and keeps straight lines', async () => {
    const { s, requests, onError } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    await requests[0].fail()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(s()).toMatchObject({ routeLoading: false, routePreview: [A, B] })
  })
})

describe('a router that does not answer', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  // `ignoreAbort`: also with a host's own `fetch` that ignores the signal.
  it.each([false, true])('saves a finished route with straight lines after 15 seconds (fetch ignores abort: %s)', async (ignoreAbort) => {
    const { s, requests, routes, onError } = setup({ ignoreAbort })
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().commitRoute()
    await vi.advanceTimersByTimeAsync(14_900)
    expect(routes()).toEqual([])
    await vi.advanceTimersByTimeAsync(200)
    expect(routes()).toEqual([[A, B]])
    expect(requests[0].signal.aborted).toBe(true)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'timeout', source: 'routing' })
  })

  it('every change of the waypoints starts the time again, and a cancelled route reports nothing', async () => {
    const { s, routes, onError } = setup({ ignoreAbort: true })
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    await vi.advanceTimersByTimeAsync(10_000)
    s().addRouteWaypoint(C)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(s().routeLoading).toBe(true)
    s().cancelDrawing()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(s()).toMatchObject({ routeLoading: false, routePreview: null })
    expect(routes()).toEqual([])
    expect(onError).not.toHaveBeenCalled()
  })
})

describe('finishing a route', () => {
  it('waits for the snapping in progress, then saves the snapped route with every waypoint', async () => {
    const { s, requests, routes, data } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().commitRoute()
    s().commitRoute() // Enter twice saves one route
    expect(routes()).toEqual([])
    await requests[0].answer()
    expect(routes()).toEqual([snapped([A, B])])
    expect(data.getState().features[0].properties._waypoints).toEqual([A, B])
    expect(s().routeWaypoints).toEqual([])
  })

  it('saves straight lines when the snapping fails', async () => {
    const { s, requests, routes } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().commitRoute()
    await requests[0].fail()
    expect(routes()).toEqual([[A, B]])
  })

  it('Esc or Backspace while waiting does not save', async () => {
    const { s, requests, routes } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B); s().addRouteWaypoint(C)
    s().commitRoute()
    s().removeLastRouteWaypoint()
    await requests[2].answer()
    expect(routes()).toEqual([])
    s().commitRoute()
    expect(routes()).toEqual([snapped([A, B])])
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().commitRoute()
    s().cancelDrawing()
    await new Promise((r) => setTimeout(r))
    expect(routes()).toHaveLength(1)
  })

  it('switching tools, or the map going away, while waiting saves the route as it is', () => {
    const { s, routes } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B)
    s().commitRoute()
    s().setEditingMode('draw-line')
    expect(routes()).toEqual([[A, B]])
    expect(s().editingMode).toBe('draw-line')
    s().setEditingMode('draw-route')
    s().addRouteWaypoint(B); s().addRouteWaypoint(C)
    s().commitRoute()
    stop()
    expect(routes()).toHaveLength(2)
    expect(routes()).toContainEqual([B, C])
  })

  it('a click on the last waypoint adds nothing (a finishing double-click on it)', () => {
    const { s, requests } = setup()
    s().addRouteWaypoint(A); s().addRouteWaypoint(B); s().addRouteWaypoint([...B])
    expect(s().routeWaypoints).toEqual([A, B])
    expect(requests).toHaveLength(1)
  })
})
