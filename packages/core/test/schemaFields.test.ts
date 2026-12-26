/** Schema field edits and the feature values they touch. */
import { describe, it, expect } from 'vitest'
import { createDataStore } from '../src/store/dataStore'
import type { GeoJSONFeature, Schema } from '../src/types/geojson'

const schemas: Schema[] = [
  { id: 'trees', name: 'Trees', fields: [{ key: 'species', label: 'Species', type: 'text', required: false }] },
  { id: 'roads', name: 'Roads', fields: [{ key: 'species', label: 'Species', type: 'text', required: false }] },
]
const pt = (id: string, properties: Record<string, unknown>, schemaId?: string): GeoJSONFeature =>
  ({ type: 'Feature', id, schemaId, geometry: { type: 'Point', coordinates: [0, 0] }, properties })

function setup(...features: GeoJSONFeature[]) {
  const store = createDataStore()
  store.getState().importGeoJSON({ type: 'FeatureCollection', metadata: { schemas, groups: [] }, features }, 'replace', { undoable: false })
  return { store, props: (id: string) => store.getState().features.find((f) => f.id === id)!.properties }
}

describe('renaming a field key', () => {
  it('moves the value of every feature that follows the schema, also without a (known) schemaId', () => {
    const { store, props } = setup(
      pt('named', { species: 'Oak' }, 'trees'),
      pt('plain', { species: 'Elm' }), // no schemaId: the first schema
      pt('dangling', { species: 'Fir' }, 'deleted-schema'), // falls back to the first schema too
      pt('other', { species: 'Asphalt' }, 'roads'),
    )
    store.getState().updateSchemaField('trees', 'species', { key: 'kind', label: 'Kind' })
    expect(props('named')).toEqual({ kind: 'Oak' })
    expect(props('plain')).toEqual({ kind: 'Elm' })
    expect(props('dangling')).toEqual({ kind: 'Fir' })
    expect(props('other')).toEqual({ species: 'Asphalt' })

    store.getState().undo()
    expect(props('plain')).toEqual({ species: 'Elm' })
  })

  it('leaves features without a schemaId alone when the schema is not the first', () => {
    const { store, props } = setup(pt('plain', { species: 'Elm' }), pt('road', { species: 'Asphalt' }, 'roads'))
    store.getState().updateSchemaField('roads', 'species', { key: 'surface' })
    expect(props('plain')).toEqual({ species: 'Elm' })
    expect(props('road')).toEqual({ surface: 'Asphalt' })
  })

  it('an empty field takes over a value already stored under the new key', () => {
    const { store, props } = setup(pt('a', { species: 'Oak', height: 12 }, 'trees'), pt('b', { species: 'Elm' }, 'trees'))
    // What "Add field" + typing its label does in the schema editor.
    store.getState().addSchemaField('trees', { key: 'field', label: '', type: 'text', required: false })
    store.getState().updateSchemaField('trees', 'field', { key: 'height', label: 'Height' })
    expect(props('a')).toEqual({ species: 'Oak', height: 12 })
    expect(props('b')).toEqual({ species: 'Elm', height: '' })
  })
})

describe('adding a field', () => {
  it('gives it to every feature that follows the schema, also without a schemaId', () => {
    const { store, props } = setup(pt('plain', {}), pt('road', {}, 'roads'))
    store.getState().addSchemaField('trees', { key: 'age', label: 'Age', type: 'number', required: false })
    expect(props('plain')).toEqual({ age: '' })
    expect(props('road')).toEqual({})
  })
})
