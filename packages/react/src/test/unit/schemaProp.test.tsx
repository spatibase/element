// The `schema` prop next to `initialData`: the load replaces the editor's schemas, the prop's must stay.
import { describe, it, expect, beforeEach } from 'vitest'
import type { FeatureCollectionInput, Schema } from '@element-editor/core'
import { useAdapterControls, type UseAdapterControlsOptions } from '@element-editor/ui'
import { renderWithProviders, resetStores, testDataStore } from '../helpers'

const parcel: Schema = { id: 'parcel', name: 'Parcel', fields: [{ key: 'owner', label: 'Owner', type: 'text', required: true }] }
const data = (metadata?: FeatureCollectionInput['metadata']): FeatureCollectionInput => ({
  type: 'FeatureCollection',
  ...(metadata && { metadata }),
  features: [{ type: 'Feature', id: 'a', schemaId: 'parcel', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }],
})

function mount(opts: UseAdapterControlsOptions) {
  function Harness(props: UseAdapterControlsOptions) {
    useAdapterControls(props)
    return null
  }
  const r = renderWithProviders(<Harness {...opts} />)
  return (next: UseAdapterControlsOptions) => r.rerender(<Harness {...next} />)
}

const store = () => testDataStore.getState()

beforeEach(resetStores)

describe('schema prop with initialData', () => {
  it('stays when the data has no schemas, so features follow it', () => {
    mount({ schema: parcel, initialData: data() })
    expect(store().schemas.map((s) => s.id)).toContain('parcel')
    expect(store().getSchemaForFeature('a')).toBe(parcel)
    expect(store().undoStack).toHaveLength(0)
  })

  it('stays next to the schemas of the data, also when the data arrives late', () => {
    const roads: Schema = { id: 'roads', name: 'Roads', fields: [] }
    const rerender = mount({ schema: parcel, initialData: null })
    rerender({ schema: parcel, initialData: data({ schemas: [roads] }) })
    expect(store().schemas).toEqual([roads, parcel])
  })

  it('a schema with the same id in the data wins', () => {
    const stored: Schema = { ...parcel, name: 'Edited parcel' }
    mount({ schema: parcel, initialData: data({ schemas: [stored] }) })
    expect(store().schemas).toEqual([stored])
  })
})
