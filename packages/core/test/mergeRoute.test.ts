import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import type { GeoJSONFeature } from '../src/types/geojson'

const route = (id: string, x: number): GeoJSONFeature => ({
  type: 'Feature', id, _drawType: 'route',
  geometry: { type: 'LineString', coordinates: [[x, 0], [x, 1]] },
  properties: { name: id, _waypoints: [[x, 0], [x, 1]] },
})

describe('mergeFeatures with routes', () => {
  it('gives a plain feature: no _drawType, no _waypoints; undo restores the routes', () => {
    const store = createDataStore()
    const before = [route('a', 0), route('b', 5)]
    store.setState({ features: before, selectedIds: ['a', 'b'] })
    expect(store.getState().mergeFeatures()).toBe(true)
    const [merged] = store.getState().features
    expect(merged.geometry).toEqual({ type: 'MultiLineString', coordinates: [[[0, 0], [0, 1]], [[5, 0], [5, 1]]] })
    expect(merged.properties).toEqual({ name: 'a' })
    expect('_drawType' in merged).toBe(false)
    expect(merged.bbox).toEqual([0, 0, 5, 1])

    store.getState().undo()
    expect(store.getState().features).toBe(before)
  })
})
