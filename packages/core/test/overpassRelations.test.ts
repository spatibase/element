import { beforeEach, describe, expect, it } from 'vitest'
import { clearOverpassCache, fetchOverpassFeatures } from '../src/utils/overpass'

// Picker lookups of OSM multipolygon relations: rings split into ways, holes, several outer parts.

type Pt = [number, number]
type Member = { role: 'outer' | 'inner'; pts: Pt[] }

const relation = (members: Member[]) => ({
  type: 'relation', id: 1, tags: { landuse: 'forest' },
  members: members.map((m, i) => ({ type: 'way', ref: i, role: m.role, geometry: m.pts.map(([lon, lat]) => ({ lat, lon })) })),
})
const lookup = (members: Member[], click?: Pt) => fetchOverpassFeatures(0, 0, 80, click, {
  fetch: (async () => new Response(JSON.stringify({ elements: [relation(members)] }))) as unknown as typeof fetch,
})

const square = (x: number, y: number, size: number): Pt[] => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]
/** The ring's corners, independent of start point and direction. */
const corners = (ring: Pt[]) => ring.slice(0, -1).map((p) => p.join()).sort()
const outer = (pts: Pt[]): Member => ({ role: 'outer', pts })
const inner = (pts: Pt[]): Member => ({ role: 'inner', pts })

beforeEach(() => clearOverpassCache())

describe('fetchOverpassFeatures: multipolygon relations', () => {
  it('an outline split into ways keeps its two-point ways', async () => {
    const [a, b, c, d] = square(0, 0, 0.01)
    const [r] = await lookup([outer([a, b]), outer([b, c]), outer([a, d]), outer([d, c])])
    expect(corners(r.geometry.coordinates[0])).toEqual(corners(square(0, 0, 0.01)))
    expect(r.geometry.coordinates).toHaveLength(1)
  })

  it('a hole split into ways is one hole', async () => {
    const [a, b, c, d] = square(0.004, 0.004, 0.002)
    const [r] = await lookup([outer(square(0, 0, 0.01)), inner([a, b, c]), inner([c, d, a])])
    expect(r.geometry.coordinates).toHaveLength(2)
    expect(corners(r.geometry.coordinates[1])).toEqual(corners(square(0.004, 0.004, 0.002)))
  })

  it('several outer parts: the part under the click, with its own hole only', async () => {
    const west = square(0, 0, 0.01), east = square(0.02, 0, 0.01)
    const members = [outer(west), outer(east), inner(square(0.004, 0.004, 0.002)), inner(square(0.022, 0.002, 0.001))]
    const inEast = await lookup(members, [0.028, 0.008])
    expect(inEast).toHaveLength(1)
    expect(corners(inEast[0].geometry.coordinates[0])).toEqual(corners(east))
    expect(inEast[0].geometry.coordinates.slice(1).map((h) => corners(h))).toEqual([corners(square(0.022, 0.002, 0.001))])
    // Same spot again (cached), another part clicked.
    const inWest = await lookup(members, [0.001, 0.001])
    expect(corners(inWest[0].geometry.coordinates[0])).toEqual(corners(west))
  })

  it('a part in a hole of a larger part: each gets its own hole', async () => {
    const lake = square(0, 0, 0.01), island = square(0.002, 0.002, 0.006)
    const innerLake = square(0.003, 0.003, 0.004), islet = square(0.004, 0.004, 0.001)
    const members = [outer(lake), outer(innerLake), inner(island), inner(islet)]
    const holesAt = async (click: Pt) => (await lookup(members, click))[0].geometry.coordinates.slice(1).map((h) => corners(h))
    expect(await holesAt([0.001, 0.001])).toEqual([corners(island)])
    expect(await holesAt([0.0035, 0.0035])).toEqual([corners(islet)])
  })

  it('a whole ring that touches the end of a split outline stays a part of its own', async () => {
    const [a, b, c, d] = square(0, 0, 0.01)
    const members = [outer([a, b, c]), outer(square(0.01, 0.01, 0.002)), outer([c, d, a])]
    const [r] = await lookup(members, [0.005, 0.005])
    expect(corners(r.geometry.coordinates[0])).toEqual(corners(square(0, 0, 0.01)))
  })

  it('no part under the click: the largest part', async () => {
    const big = square(0.02, 0, 0.01)
    const found = await lookup([outer(square(0, 0, 0.002)), outer(big)], [0.015, 0.05])
    expect(found).toHaveLength(1)
    expect(corners(found[0].geometry.coordinates[0])).toEqual(corners(big))
  })

  it('an outline with a way missing is still closed with a straight line', async () => {
    const [a, b, c, d] = square(0, 0, 0.01)
    // The middle way comes first, so the ring has to grow at both ends.
    const [r] = await lookup([outer([b, c]), outer([a, b]), outer([c, d])])
    expect(corners(r.geometry.coordinates[0])).toEqual(corners(square(0, 0, 0.01)))
  })
})
