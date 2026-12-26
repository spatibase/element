/** deleteGroup and the selection. */
import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import type { GeoJSONFeature } from '../src/types/geojson'

const pt = (id: string): GeoJSONFeature =>
  ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [0, 0] }, properties: { name: id } })

/** a and b in a group, c outside; a, b and c selected. */
function setup() {
  const store = createDataStore()
  store.getState().importGeoJSON({ type: 'FeatureCollection', features: [pt('a'), pt('b'), pt('c')] }, 'replace', { undoable: false })
  store.getState().setSelection(['a', 'b'])
  const group = store.getState().groupSelection('G')!
  store.getState().setSelection(['a', 'b', 'c'])
  return { store, group }
}

describe('deleteGroup', () => {
  it('with its features: they leave the selection, others stay selected', () => {
    const { store, group } = setup()
    store.getState().deleteGroup(group, 'delete-features')
    expect(store.getState().features.map((f) => f.id)).toEqual(['c'])
    expect(store.getState().selectedIds).toEqual(['c'])
  })

  it('a selected group that is deleted leaves nothing for Delete to remove (no empty undo step)', () => {
    const { store, group } = setup()
    store.getState().setSelection(['a', 'b'])
    store.getState().deleteGroup(group, 'delete-features')
    const steps = store.getState().undoStack.length
    store.getState().deleteSelection()
    expect(store.getState().undoStack).toHaveLength(steps)
  })

  it('ungrouping keeps the selection', () => {
    const { store, group } = setup()
    store.getState().deleteGroup(group, 'ungroup')
    expect(store.getState().selectedIds).toEqual(['a', 'b', 'c'])
  })
})
