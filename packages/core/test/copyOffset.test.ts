/** Where duplicate / paste put the copy. */
import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import { getGeometryBBox } from '../src/utils/geojson'
import type { Geometry } from '../src/types/geojson'

const square = (x: number, y = 0): Geometry => ({ type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] })

function duplicate(geometry: Geometry, mode: 'visual' | 'spatial', zoom = 14): Geometry {
  const store = createDataStore()
  store.setState({ geometryMode: mode, currentZoom: zoom })
  store.getState().importGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'a', geometry, properties: {} }] }, 'replace')
  expect(store.getState().duplicateFeature('a')).toBe(true)
  return store.getState().features[1].geometry
}

describe('spatial mode', () => {
  it.each([0, 100, 179.5, 190, -200])('a shape at longitude %d stays there, moved a little to the south-east', (x) => {
    const [w, s, e, n] = getGeometryBBox(duplicate(square(x, 45), 'spatial'))
    expect(w - x).toBeCloseTo(0.0005, 4)
    expect(e - (x + 1)).toBeCloseTo(0.0005, 4)
    expect(s - 45).toBeCloseTo(-0.0005, 4)
    expect(n - 46).toBeCloseTo(-0.0005, 4)
  })

  it('every member of a geometry collection moves', () => {
    const point: Geometry = { type: 'Point', coordinates: [10, 20] }
    const copy = duplicate({ type: 'GeometryCollection', geometries: [point, { type: 'Point', coordinates: [11, 20] }] }, 'spatial')
    if (copy.type !== 'GeometryCollection') throw new Error(copy.type)
    expect(copy.geometries[0].coordinates).not.toEqual([10, 20])
    expect(copy.geometries[1].coordinates).not.toEqual([11, 20])
    expect('coordinates' in copy).toBe(false)
  })
})

describe('visual mode', () => {
  it('zoomed out, the copy stays on the map', () => {
    const [, south] = getGeometryBBox(duplicate(square(0, -80), 'visual', 0))
    expect(south).toBe(-85)
    expect(getGeometryBBox(duplicate(square(0, -89), 'visual', 0))[1]).toBe(-89) // already below the map: no further
  })

  it('elsewhere the offset is 20 px', () => {
    expect(getGeometryBBox(duplicate(square(0, 0), 'visual', 4))[1]).toBeCloseTo(-20 * 360 / (256 * 16), 9)
  })
})
