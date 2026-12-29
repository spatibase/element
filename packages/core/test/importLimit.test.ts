/** importGeoJSON and `maxFeatures`: only features that would really be added count. */
import { describe, it, expect, vi } from 'vitest'
import { createDataStore } from '../src/store/dataStore'

const point = (id: string, x = 0) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Point', coordinates: [x, 0] } })
const fc = (...features: unknown[]) => ({ type: 'FeatureCollection', features })

function setup() {
  const onError = vi.fn()
  const ds = createDataStore({ onError })
  ds.getState().setMaxFeatures(2)
  return { ds, onError }
}

describe('importGeoJSON at the feature limit', () => {
  it('merging features that are all on the map already is not cut short', () => {
    const { ds, onError } = setup()
    const all = fc(point('a'), point('b', 1))
    ds.getState().importGeoJSON(all, 'replace')
    expect(ds.getState().importGeoJSON(all, 'merge')).toEqual({ skipped: 0, duplicates: 2, truncated: false, refused: 0 })
    expect(onError).not.toHaveBeenCalled()
  })

  it('unusable and repeated features after the last one that fits are counted, not cut off', () => {
    const { ds, onError } = setup()
    const r = ds.getState().importGeoJSON(fc(point('a'), point('b'), { type: 'Feature', geometry: null }, point('a')), 'replace')
    expect(r).toEqual({ skipped: 1, duplicates: 1, truncated: false, refused: 0 })
    expect(onError).not.toHaveBeenCalled()
  })

  it('still stops and reports when a new feature has no room', () => {
    const { ds, onError } = setup()
    const r = ds.getState().importGeoJSON(fc(point('a'), point('b'), point('b'), point('c'), point('d')), 'replace')
    expect(r).toEqual({ skipped: 0, duplicates: 1, truncated: true, refused: 0 })
    expect(ds.getState().features.map((f) => f.id)).toEqual(['a', 'b'])
    expect(onError).toHaveBeenCalledTimes(1)
  })
})
