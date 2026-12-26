// The editor's paste handler with GeoJSON from outside (a synthetic event, never the real clipboard).
import { describe, it, expect, beforeEach } from 'vitest'
import { act } from '@testing-library/react'
import { useKeyboardShortcuts } from '@element-editor/ui'
import { renderWithProviders, resetStores, testDataStore } from '../helpers'

function Harness() {
  useKeyboardShortcuts()
  return null
}
function paste(text: string) {
  const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => text } })
  act(() => { document.body.dispatchEvent(event) })
}

beforeEach(resetStores)

describe('pasting GeoJSON', () => {
  it('a feature without geometry is left out, the others are pasted', () => {
    renderWithProviders(<Harness />)
    paste(JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: null },
        { type: 'Feature', geometry: null, properties: {} },
      ],
    }))
    expect(testDataStore.getState().features).toHaveLength(1)
    expect(testDataStore.getState().selectedIds).toEqual([testDataStore.getState().features[0].id])
  })
})
