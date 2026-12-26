import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearOverpassCache, fetchOverpassFeatures, OverpassError, overpassErrorMessage } from '../src/utils/overpass'

const asFetch = (f: unknown) => f as typeof fetch
const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body)))
const park = {
  type: 'way', id: 1, tags: { leisure: 'park' },
  geometry: [[0, 0], [0, 0.01], [0.01, 0.01], [0.01, 0], [0, 0]].map(([lon, lat]) => ({ lat, lon })),
}

beforeEach(() => clearOverpassCache())

describe('fetchOverpassFeatures: a query the server gave up on', () => {
  // Overpass reports these with HTTP 200, no (or only some) elements and a `remark`.
  const failed = (remark: string) => ({ elements: [], remark })

  it('a server-side timeout rejects with `timeout` instead of "nothing found"', async () => {
    const f = answer(failed('runtime error: Query timed out in "query" at line 3 after 11 seconds.'))
    const err = await fetchOverpassFeatures(50, 14, 80, undefined, { fetch: asFetch(f) }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(OverpassError)
    expect((err as OverpassError).code).toBe('timeout')
    expect(overpassErrorMessage(err)).toMatch(/took too long/)
  })

  it('any other runtime error rejects with `busy`', async () => {
    const f = answer(failed('runtime error: Query run out of memory in "recurse" at line 4 using about 512 MB of RAM.'))
    await expect(fetchOverpassFeatures(50, 14, 80, undefined, { fetch: asFetch(f) })).rejects.toMatchObject({ code: 'busy' })
  })

  it('is not cached: the next click on the spot asks again', async () => {
    await fetchOverpassFeatures(0.005, 0.005, 80, undefined, { fetch: asFetch(answer(failed('runtime error: Query timed out in "query" at line 3 after 11 seconds.'))) }).catch(() => {})
    const found = await fetchOverpassFeatures(0.005, 0.005, 80, undefined, { fetch: asFetch(answer({ elements: [park] })) })
    expect(found).toHaveLength(1)
  })

  it('an answer cut short is an error too: the clicked shape may be missing from it', async () => {
    const f = answer({ elements: [park], remark: 'runtime error: Query timed out in "print" at line 14 after 11 seconds.' })
    await expect(fetchOverpassFeatures(0.005, 0.005, 80, undefined, { fetch: asFetch(f) })).rejects.toMatchObject({ code: 'timeout' })
  })

  it('a remark that is not an error changes nothing', async () => {
    const f = answer({ elements: [park], remark: 'Considering a different server' })
    await expect(fetchOverpassFeatures(0.005, 0.005, 80, undefined, { fetch: asFetch(f) })).resolves.toHaveLength(1)
  })
})

describe('fetchOverpassFeatures: cache', () => {
  it('a wider search on the same spot asks again, the same search does not', async () => {
    // The click is in the middle of a big park: its edge is out of reach of the 80 m search.
    const f = vi.fn(async (_url: string, init: RequestInit) =>
      new Response(JSON.stringify({ elements: decodeURIComponent(String(init.body)).includes('around:80,') ? [] : [park] })))
    const search = (radius: number) => fetchOverpassFeatures(0.005, 0.005, radius, [0.005, 0.005], { fetch: asFetch(f) })
    expect(await search(80)).toHaveLength(0)
    expect(await search(400)).toHaveLength(1)
    expect(await search(400)).toHaveLength(1)
    expect(f).toHaveBeenCalledTimes(2)
  })
})
