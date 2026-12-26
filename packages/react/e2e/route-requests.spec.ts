/**
 * Route: the preview always belongs to the points on the map (last point removed, slow answers, cancel).
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, flyTo, screenPoint } from './helpers'

const STOPS = [[2.32, 48.865], [2.34, 48.85], [2.36, 48.865]]

/** Answers the routing service: the path through each pair gets one extra point. `delay` in ms, or 'fail'. */
async function mockRouting(page: Page, answer: (stops: number) => { delay: number; fail?: boolean }) {
  await page.route('**/route/v1/**', async (r) => {
    const stops = new URL(r.request().url()).pathname.split('/').pop()!.split(';').map((p) => p.split(',').map(Number))
    const { delay, fail } = answer(stops.length)
    if (delay) await new Promise((done) => setTimeout(done, delay))
    if (fail) return r.abort().catch(() => {})
    const coordinates = stops.flatMap((p, i) => (i ? [[(p[0] + stops[i - 1][0]) / 2, p[1] + 0.001], p] : [p]))
    await r.fulfill({ json: { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates } }] } }).catch(() => {})
  })
}
async function clickStops(page: Page, stops: number[][]) {
  await page.goto('/')
  await waitForMap(page)
  await flyTo(page, [48.855, 2.35], 12)
  await page.waitForTimeout(500)
  await page.locator(MAP).first().hover()
  await page.keyboard.press('c')
  for (const [lng, lat] of stops) {
    const p = await screenPoint(page, lng, lat)
    await page.mouse.move(p.x, p.y)
    await page.mouse.click(p.x, p.y)
    await page.waitForTimeout(350)
  }
}
const route = (page: Page) => page.evaluate(() => {
  const s = window.__elementEditorTest!.uiStore.getState()
  return { stops: s.routeWaypoints.length, preview: s.routePreview?.length ?? null, loading: s.routeLoading }
})

test('after Backspace the shorter route follows the roads again', async ({ page }) => {
  await mockRouting(page, () => ({ delay: 0 }))
  await clickStops(page, STOPS)
  await expect.poll(() => route(page)).toEqual({ stops: 3, preview: 5, loading: false })
  await page.keyboard.press('Backspace')
  await expect.poll(() => route(page)).toEqual({ stops: 2, preview: 3, loading: false })
  await page.keyboard.press('Enter')
  const saved = () => page.evaluate(() => (window.__elementEditorTest!.dataStore.getState().features[0]?.geometry.coordinates as unknown[] | undefined)?.length)
  await expect.poll(saved).toBe(3)
})

test('a slow older answer does not replace the newer route', async ({ page }) => {
  await mockRouting(page, (stops) => ({ delay: stops === 2 ? 1500 : 0 }))
  await clickStops(page, STOPS)
  await page.waitForTimeout(1800)
  expect(await route(page)).toEqual({ stops: 3, preview: 5, loading: false })
})

test('a request that fails after Escape leaves no line behind', async ({ page }) => {
  await mockRouting(page, () => ({ delay: 1200, fail: true }))
  await clickStops(page, STOPS.slice(0, 2))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1600)
  expect(await route(page)).toEqual({ stops: 0, preview: null, loading: false })
})
