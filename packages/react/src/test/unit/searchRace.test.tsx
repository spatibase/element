import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @element-editor/ui sources, tested here (its package has no test runner).
import { useNominatim } from '../../../../ui/src/hooks/useNominatim'

// Search answers that arrive after the query has changed.

const place = (name: string) => ({ place_id: name.length, display_name: name, lat: '50', lon: String(name.length), type: 'city', addresstype: 'city' })

/** Requests in order; like the real `fetch`, an aborted one rejects. */
let requests: { q: string; signal: AbortSignal; answer: (names: string[]) => Promise<void> }[] = []

beforeEach(() => {
  vi.useFakeTimers()
  requests = []
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const signal = init.signal!
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    requests.push({
      q: new URL(url).searchParams.get('q')!,
      signal,
      answer: (names) => act(async () => { resolve(new Response(JSON.stringify(names.map(place)))); await vi.advanceTimersByTimeAsync(0) }),
    })
  })))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const debounce = () => act(async () => { await vi.advanceTimersByTimeAsync(400) })
const setup = (q: string) => renderHook(({ q }) => useNominatim(q), { initialProps: { q } })
const names = (r: { results: { display_name: string }[] }) => r.results.map((x) => x.display_name)

describe('useNominatim: answers to an older query', () => {
  it('an answer that lands while the next query waits is dropped', async () => {
    const { result, rerender } = setup('Paris')
    await debounce()
    rerender({ q: 'Prague' })
    await requests[0].answer(['Paris'])
    expect(names(result.current)).toEqual([])
    expect(result.current.loading).toBe(true)
  })

  it('an answer that lands after the box was cleared is dropped', async () => {
    const { result, rerender } = setup('Paris')
    await debounce()
    rerender({ q: '' })
    await requests[0].answer(['Paris'])
    expect(names(result.current)).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('a cancelled search does not end the loading state of the one that replaced it', async () => {
    const { result, rerender } = setup('Paris')
    await debounce()
    rerender({ q: 'Prague' })
    await act(async () => { result.current.flush(); await vi.advanceTimersByTimeAsync(0) }) // Enter
    expect(requests.map((r) => r.q)).toEqual(['Paris', 'Prague'])
    expect(requests[0].signal.aborted).toBe(true)
    expect(result.current.loading).toBe(true)
    await requests[1].answer(['Prague'])
    expect(names(result.current)).toEqual(['Prague'])
    expect(result.current.loading).toBe(false)
  })
})
