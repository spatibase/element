/**
 * uiStore commitCutHole / commitSliceShape: routed through the registered geometry runner (the
 * worker client in @element-editor/ui), with a main-thread fallback when none is registered.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import type { Geometry, Polygon } from 'geojson'
import { createDataStore } from '../src/store/dataStore'
import { createUIStore } from '../src/store/uiStore'
import { setGeometryRunner, type GeometryRunner } from '../src/utils/geometryRunner'
import type { GeoJSONFeature } from '../src/types/geojson'

const square: GeoJSONFeature = {
  type: 'Feature', id: 'sq', properties: { name: 'A' },
  geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
}

function setup() {
  const ds = createDataStore()
  ds.getState().importGeoJSON({ type: 'FeatureCollection', features: [square] }, 'replace', { undoable: false })
  ds.setState({ selectedIds: ['sq'] })
  const onError = vi.fn()
  const ui = createUIStore(ds, { onError })
  return { ds, ui, onError }
}

afterEach(() => setGeometryRunner(null))

describe('cut hole / slice routing', () => {
  it('cut hole runs on the main thread when no runner is registered', async () => {
    const { ds, ui, onError } = setup()
    ui.setState({ editingMode: 'cut-hole', polygonInProgress: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75]] })
    await ui.getState().commitCutHole()
    expect(onError).not.toHaveBeenCalled()
    expect((ds.getState().features[0].geometry as Polygon).coordinates).toHaveLength(2) // outer + hole
    expect(ds.getState().undoStack).toHaveLength(1)
  })

  it('cut hole and slice post to the registered runner and apply its result', async () => {
    const result: Geometry = { type: 'MultiPolygon', coordinates: [
      [[[0, 0], [0.5, 0], [0.5, 1], [0, 1], [0, 0]]],
      [[[0.5, 0], [1, 0], [1, 1], [0.5, 1], [0.5, 0]]],
    ] }
    const runner = vi.fn<GeometryRunner>(async () => result)
    setGeometryRunner(runner)
    const { ds, ui, onError } = setup()
    ui.setState({ editingMode: 'slice-shape', lineInProgress: [[0.5, -1], [0.5, 2]] })
    await ui.getState().commitSliceShape()
    expect(runner).toHaveBeenCalledWith(expect.objectContaining({ type: 'slice-shape', line: [[0.5, -1], [0.5, 2]] }))
    expect(onError).not.toHaveBeenCalled()
    expect(ds.getState().features).toHaveLength(2)
    expect(ds.getState().features.every((f) => f.properties.name === 'A')).toBe(true)
    expect(ds.getState().undoStack).toHaveLength(1)
    expect(ui.getState().geometryProcessing).toBe(false)
  })

  it('a runner error is reported, the feature is untouched and processing ends', async () => {
    setGeometryRunner(async () => { throw new Error('Failed to cut hole: resulting shape is empty or invalid.') })
    const { ds, ui, onError } = setup()
    ui.setState({ editingMode: 'cut-hole', polygonInProgress: [[5, 5], [6, 5], [6, 6]] })
    await ui.getState().commitCutHole()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(ds.getState().features[0].geometry).toEqual(square.geometry)
    expect(ui.getState().geometryProcessing).toBe(false)
  })
})

describe('cut hole only changes the shape when it cuts something', () => {
  const cut = async (ring: [number, number][], over: Partial<GeoJSONFeature> = {}) => {
    const { ds, ui, onError } = setup()
    ds.setState({ features: [{ ...square, ...over }] })
    const before = ds.getState().features
    ui.setState({ editingMode: 'cut-hole', polygonInProgress: ring })
    await ui.getState().commitCutHole()
    return { before, after: ds.getState().features, undo: ds.getState().undoStack.length, onError }
  }

  it.each<[string, [number, number][]]>([
    ['away from the shape', [[5, 5], [6, 5], [6, 6]]],
    ['against its edge', [[1, 0], [2, 0], [2, 1], [1, 1]]],
    ['against part of its edge', [[1, 0.2], [2, 0.2], [2, 0.8], [1, 0.8]]],
  ])('a hole drawn %s changes nothing, adds no undo step, and says so', async (_name, ring) => {
    const { before, after, undo, onError } = await cut(ring, { _drawType: 'rectangle' })
    expect(after).toBe(before) // no store write: still a rectangle
    expect(undo).toBe(0)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].message).toMatch(/is outside the shape, so nothing changed/)
  })

  it.each<[string, [number, number][]]>([
    ['a tiny hole', [[0.5, 0.5], [0.5000001, 0.5], [0.5, 0.5000001]]],
    ['a hole over the edge', [[0.9, 0.4], [1.5, 0.4], [1.5, 0.6], [0.9, 0.6]]],
    ['a corner cut along existing points', [[0, 0], [1, 0], [1, 1]]],
  ])('%s still cuts', async (_name, ring) => {
    const { before, after, undo, onError } = await cut(ring)
    expect(after).not.toBe(before)
    expect(undo).toBe(1)
    expect(onError).not.toHaveBeenCalled()
  })
})

describe('slice only changes the shape when it splits it', () => {
  const sliceWith = async (line: [number, number][], ui: ReturnType<typeof setup>['ui']) => {
    ui.setState({ editingMode: 'slice-shape', lineInProgress: line })
    await ui.getState().commitSliceShape()
  }

  it('main thread: a line across the shape splits it in one undo step', async () => {
    const { ds, ui, onError } = setup()
    await sliceWith([[0.5, -1], [0.5, 2]], ui)
    expect(onError).not.toHaveBeenCalled()
    expect(ds.getState().features).toHaveLength(2)
    expect(ds.getState().undoStack).toHaveLength(1)
  })

  it('main thread: a line that stops inside the shape changes nothing, adds no undo step, and says so', async () => {
    const { ds, ui, onError } = setup()
    const before = ds.getState().features
    await sliceWith([[0.5, -1], [0.5, 0.6]], ui)
    expect(ds.getState().features).toBe(before) // no store write at all
    expect(ds.getState().features[0].geometry).toEqual(square.geometry)
    expect(ds.getState().undoStack).toHaveLength(0)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].message).toMatch(/didn't cut the shape apart, so nothing changed/)
    expect(ui.getState().geometryProcessing).toBe(false)
  })

  it('main thread: a line that misses the shape changes nothing', async () => {
    const { ds, ui, onError } = setup()
    const before = ds.getState().features
    await sliceWith([[2, -1], [2, 2]], ui)
    expect(ds.getState().features).toBe(before)
    expect(ds.getState().undoStack).toHaveLength(0)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('runner: a notched single polygon back from the worker is not applied', async () => {
    const notched: Geometry = { type: 'Polygon', coordinates: [[[0, 0], [0.49, 0], [0.49, 0.6], [0.51, 0.6], [0.51, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] }
    setGeometryRunner(async () => notched)
    const { ds, ui, onError } = setup()
    const before = ds.getState().features
    await sliceWith([[0.5, -1], [0.5, 0.6]], ui)
    expect(ds.getState().features).toBe(before)
    expect(ds.getState().undoStack).toHaveLength(0)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('a two-part shape that comes back in two parts was not split: nothing changes', async () => {
    const twoParts: GeoJSONFeature = {
      type: 'Feature', id: 'mp', properties: {},
      geometry: { type: 'MultiPolygon', coordinates: [
        [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
        [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]],
      ] },
    }
    const ds = createDataStore()
    ds.getState().importGeoJSON({ type: 'FeatureCollection', features: [twoParts] }, 'replace', { undoable: false })
    ds.setState({ selectedIds: ['mp'] })
    const onError = vi.fn()
    const ui = createUIStore(ds, { onError })
    const before = ds.getState().features
    await sliceWith([[0.5, -1], [0.5, 0.6]], ui) // notches the first part only
    expect(ds.getState().features).toBe(before)
    expect(ds.getState().undoStack).toHaveLength(0)
    expect(onError).toHaveBeenCalledTimes(1)

    await sliceWith([[0.5, -1], [0.5, 2]], ui) // splits the first part: 3 pieces
    expect(ds.getState().features).toHaveLength(3)
    expect(ds.getState().undoStack).toHaveLength(1)
  })
})

// @turf/buffer folds longitudes into [-180, 180]; the shape and the slice line may lie beyond that
// (dragged into the next world copy) or cross the antimeridian.
describe('slice at the antimeridian (main thread)', () => {
  it.each([
    ['crosses 180', 179.5],
    ['lies beyond 180', 190],
    ['lies beyond -180', -200],
    ['two turns away', 730],
  ])('splits a shape that %s, pieces stay on its turn of the world', async (_name, x) => {
    const { ds, ui, onError } = setup()
    ds.getState().updateFeature('sq', { geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] } })
    ui.setState({ editingMode: 'slice-shape', lineInProgress: [[x + 0.5, -1], [x + 0.5, 2]] })
    await ui.getState().commitSliceShape()
    expect(onError).not.toHaveBeenCalled()
    expect(ds.getState().features).toHaveLength(2)
    for (const f of ds.getState().features) {
      const lngs = (f.geometry as Polygon).coordinates[0].map((p) => p[0])
      expect(Math.min(...lngs)).toBeGreaterThanOrEqual(x)
      expect(Math.max(...lngs)).toBeLessThanOrEqual(x + 1)
      expect(Math.max(...lngs) - Math.min(...lngs)).toBeCloseTo(0.5, 5)
    }
  })
})
