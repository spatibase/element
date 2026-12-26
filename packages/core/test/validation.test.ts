/** validateFeature's automatic geometry clean-up (repeated points, open rings). */
import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import { validateFeature } from '../src/utils/validation'
import type { GeoJSONFeature, Geometry } from '../src/types/geojson'

const feature = (geometry: Geometry): GeoJSONFeature => ({ type: 'Feature', id: 'a', geometry, properties: {} })
const cleaned = (geometry: Geometry) => (validateFeature(feature(geometry), { id: 's', name: 'S', fields: [] }).fixedFeature ?? feature(geometry)).geometry.coordinates
/** 3D positions, typed as the public types have them. */
const pos = (...p: number[][]) => p as [number, number][]

describe('geometry clean-up', () => {
  it('still drops repeated points and closes rings', () => {
    expect(cleaned({ type: 'LineString', coordinates: [[0, 0], [0, 0], [1, 1]] })).toEqual([[0, 0], [1, 1]])
    expect(cleaned({ type: 'LineString', coordinates: pos([0, 0, 5], [0, 0, 5], [1, 1, 5]) })).toEqual([[0, 0, 5], [1, 1, 5]])
    expect(cleaned({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 0], [1, 1]]] })).toEqual([[[0, 0], [1, 0], [1, 1], [0, 0]]])
  })

  it('keeps points that differ in altitude only', () => {
    const track = pos([0, 0, 100], [0, 0, 150], [1, 1, 150])
    expect(cleaned({ type: 'LineString', coordinates: track })).toEqual(track)
    expect(cleaned({ type: 'MultiLineString', coordinates: [track] })).toEqual([track])
  })

  it('never leaves a line with one position', () => {
    expect(cleaned({ type: 'LineString', coordinates: [[2, 2], [2, 2]] })).toEqual([[2, 2], [2, 2]])
    expect(cleaned({ type: 'MultiLineString', coordinates: [[[2, 2], [2, 2]], [[0, 0], [1, 1]]] })).toEqual([[[2, 2], [2, 2]], [[0, 0], [1, 1]]])
  })

  it('renaming an imported vertical line keeps its geometry', () => {
    const borehole: Geometry = { type: 'LineString', coordinates: pos([14.4, 50.1, 200], [14.4, 50.1, 150], [14.4, 50.1, 80]) }
    const store = createDataStore()
    store.getState().importGeoJSON({ type: 'FeatureCollection', features: [feature(borehole)] }, 'replace')
    store.getState().updateFeature('a', { properties: { name: 'B-12' } })
    expect(store.getState().features[0].geometry).toEqual(borehole)
  })
})
