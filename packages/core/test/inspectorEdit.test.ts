/** updateFeaturesFromEditor: the GeoJSON inspector writing edited text to the store. */
import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import type { GeoJSONFeature } from '../src/types/geojson'

const pt = (id: string, x: number): GeoJSONFeature =>
  ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [x, 0] }, properties: { name: id } })

function setup() {
  const store = createDataStore()
  store.getState().importGeoJSON({ type: 'FeatureCollection', features: [pt('a', 1), pt('b', 2)] }, 'replace')
  const text = () => JSON.parse(store.getState().exportGeoJSON()).features as GeoJSONFeature[]
  const write = (features: unknown[]) => store.getState().updateFeaturesFromEditor({ type: 'FeatureCollection', features })
  return { store, text, write, features: () => store.getState().features }
}

describe('updateFeaturesFromEditor', () => {
  it('recomputes the bbox when the coordinates were edited', () => {
    const { text, write, features } = setup()
    const edited = text()
    expect(edited[0].bbox).toEqual([1, 0, 1, 0]) // the text carries it, the user only edits the coordinates
    edited[0].geometry = { type: 'Point', coordinates: [50, 10] }
    write(edited)
    expect(features()[0].bbox).toEqual([50, 10, 50, 10])
  })

  it('an emptied geometry has no bbox', () => {
    const { text, write, features } = setup()
    const edited = text()
    edited[0].geometry = { type: 'LineString', coordinates: [] }
    write(edited)
    expect('bbox' in features()[0]).toBe(false)
  })

  it('a feature copied in the text gets its own id', () => {
    const { store, text, write, features } = setup()
    const [a, b] = text()
    write([a, { ...a, geometry: { type: 'Point', coordinates: [9, 9] } }, b])
    const ids = features().map((f) => f.id)
    expect(ids[0]).toBe('a')
    expect(ids[2]).toBe('b')
    expect(new Set(ids).size).toBe(3)
    store.getState().deleteFeature(ids[1])
    expect(features().map((f) => f.id)).toEqual(['a', 'b'])
  })

  it('an untouched feature keeps its id over a copy placed before it', () => {
    const { text, write, features } = setup()
    const original = features()[0]
    write([text()[0], original, features()[1]])
    expect(features()[1]).toBe(original)
    expect(features()[0].id).not.toBe('a')
  })

  it('an unknown group is left out, so the feature stays in the layer list', () => {
    const { store, text, write, features } = setup()
    store.getState().addGroup('G')
    const g = store.getState().groups[0].id
    const [a, b] = text()
    write([{ ...a, groupId: 'nope' }, { ...b, groupId: g }])
    expect('groupId' in features()[0]).toBe(false)
    expect(features()[1].groupId).toBe(g)
  })
})
