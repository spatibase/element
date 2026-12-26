/** Copy and paste: what goes to the system clipboard, and pasting GeoJSON that didn't come from this editor. */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import type { GeoJSONFeature } from '../src/types/geojson'

const pt = (id: string, over: Record<string, unknown> = {}): GeoJSONFeature =>
  ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [10, 20] }, properties: { name: id }, ...over }) as GeoJSONFeature

/** What the paste handler does with a FeatureCollection from the system clipboard. */
function paste(store: ReturnType<typeof createDataStore>, features: unknown[]) {
  store.setState({ clipboard: features as GeoJSONFeature[] })
  return store.getState().pasteSelection()
}

afterEach(() => vi.unstubAllGlobals())

describe('pasteSelection', () => {
  it('takes features with null or missing properties', () => {
    const store = createDataStore()
    expect(paste(store, [pt('a', { properties: null }), pt('b', { properties: undefined })])).toBe(true)
    expect(store.getState().features.map((f) => f.properties)).toEqual([{ name: 'Point (copy)' }, { name: 'Point (copy)' }])
  })

  it('leaves out features without a usable geometry and pastes the rest', () => {
    const store = createDataStore()
    expect(paste(store, [pt('a'), pt('b', { geometry: null }), null])).toBe(true)
    expect(store.getState().features.map((f) => f.properties.name)).toEqual(['a (copy)'])
  })

  it('nothing usable: no paste, no undo step', () => {
    const store = createDataStore()
    expect(paste(store, [pt('b', { geometry: null })])).toBe(false)
    expect(store.getState().undoStack).toHaveLength(0)
  })

  it('drops a group this editor does not have, keeps one it has', () => {
    const store = createDataStore()
    store.setState({ groups: [{ id: 'g1', name: 'Park', collapsed: false }] })
    paste(store, [pt('a', { groupId: 'g1' }), pt('b', { groupId: 'from-another-editor' })])
    expect(store.getState().features.map((f) => f.groupId)).toEqual(['g1', undefined])
  })

  it('a copy pasted after its group was deleted is ungrouped', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {} } })
    const store = createDataStore()
    store.getState().addFeature(pt('a'))
    const group = store.getState().groupSelection('Park')!
    await store.getState().copySelection()
    store.getState().deleteGroup(group, 'delete-features')
    store.getState().pasteSelection()
    expect(store.getState().features).toHaveLength(1)
    expect(store.getState().features[0].groupId).toBeUndefined()
  })
})

describe('copySelection', () => {
  it('writes plain GeoJSON: no internal validation state', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const store = createDataStore()
    store.getState().addFeature(pt('a', { properties: {} })) // "name" is required: has a validation error
    expect(store.getState().features[0]._validation?.errors).toHaveLength(1)
    await store.getState().copySelection()
    const [copied] = JSON.parse(writeText.mock.calls[0][0]).features
    expect(copied).toEqual({ type: 'Feature', id: 'a', geometry: { type: 'Point', coordinates: [10, 20] }, properties: {}, bbox: [10, 20, 10, 20] })
  })
})
