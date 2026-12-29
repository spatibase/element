/** Topological editing: what an insert or a delete on a shared boundary does to the neighbours. */
import { describe, it, expect } from 'vitest'
import type { GeoJSONFeature } from '../src/types/geojson'
import { commitTopoDelete, commitTopoInsert } from '../src/utils/topology'

type Ring = number[][]
const OUTLINE: Ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
const TRIANGLE: Ring = [[2, 2], [4, 2], [3, 4], [2, 2]]
const area = (id: string, coordinates: Ring[]) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates } }) as unknown as GeoJSONFeature
const areas = (id: string, coordinates: Ring[][]) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'MultiPolygon', coordinates } }) as unknown as GeoJSONFeature

describe('commitTopoDelete', () => {
  it('leaves a neighbour alone when its hole would drop below three points', () => {
    expect(commitTopoDelete([area('plug', [TRIANGLE]), area('b', [OUTLINE, TRIANGLE])], 'plug', [[3, 4]])).toEqual([])
    expect(commitTopoDelete([area('plug', [TRIANGLE]), areas('b', [[OUTLINE, TRIANGLE]])], 'plug', [[3, 4]])).toEqual([])
  })

  it('still removes the point from a hole that has enough of them', () => {
    const hole: Ring = [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]
    const [update] = commitTopoDelete([area('plug', [hole]), area('b', [OUTLINE, hole])], 'plug', [[4, 4]])
    expect(update.patch.geometry).toEqual({ type: 'Polygon', coordinates: [OUTLINE, [[2, 2], [4, 2], [2, 4], [2, 2]]] })
  })
})

describe('commitTopoInsert', () => {
  it('adds the point everywhere a neighbour has the edge, as one update', () => {
    const below: Ring = [[0, 0], [10, 0], [5, -5], [0, 0]]
    const updates = commitTopoInsert([area('a', [OUTLINE]), areas('b', [[OUTLINE], [below]])], 'a', [0, 0], [10, 0], [5, 1])
    expect(updates).toHaveLength(1)
    expect(updates[0].patch.geometry).toEqual({ type: 'MultiPolygon', coordinates: [
      [[[0, 0], [5, 1], [10, 0], [10, 10], [0, 10], [0, 0]]],
      [[[0, 0], [5, 1], [10, 0], [5, -5], [0, 0]]],
    ] })
  })

  it('handles an edge that one ring runs along twice', () => {
    const spike: Ring = [[0, 0], [5, 0], [5, 5], [5, 0], [9, 0], [0, 0]]
    const [update] = commitTopoInsert([area('a', [OUTLINE]), area('b', [spike])], 'a', [5, 0], [5, 5], [6, 2])
    expect(update.patch.geometry.coordinates).toEqual([[[0, 0], [5, 0], [6, 2], [5, 5], [6, 2], [5, 0], [9, 0], [0, 0]]])
  })

  it('gives the new point of a 3D neighbour an altitude', () => {
    const [update] = commitTopoInsert([area('a', [OUTLINE]), area('b', [[[0, 0, 4], [10, 0, 8], [5, -5, 6], [0, 0, 4]]])], 'a', [0, 0], [10, 0], [5, 1])
    expect(update.patch.geometry.coordinates).toEqual([[[0, 0, 4], [5, 1, 6], [10, 0, 8], [5, -5, 6], [0, 0, 4]]])
  })
})
