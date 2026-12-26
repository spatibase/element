/**
 * The transform box follows its features when something else moves them (undo, redo, an app update).
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const area = (id: string, rings: number[][][], more: object = {}) =>
  ({ type: 'Feature', id, geometry: { type: 'Polygon', coordinates: rings }, properties: { name: id }, ...more })

async function open(page: Page, ...features: object[]) {
  await page.goto('/')
  await waitForMap(page)
  await page.locator(MAP).first().click()
  await importGeoJSON(page, JSON.stringify({ type: 'FeatureCollection', features }))
  await flyTo(page, [48.855, 2.35], 12)
  await page.waitForTimeout(500)
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(200)
}

const handles = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('.leaflet-marker-icon, .maplibregl-marker')].map((el) => {
    const r = el.getBoundingClientRect()
    return [Math.round(r.x), Math.round(r.y)]
  }))

test('undo and redo take the box along', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('a')
  await page.waitForTimeout(300)
  const before = await handles(page)
  expect(before.length).toBe(9)
  const p = await screenPoint(page, 2.34, 48.855)
  await drag(page, p, { x: p.x + 60, y: p.y + 40 })
  const moved = await handles(page)
  expect(moved).not.toEqual(before)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => handles(page)).toEqual(before)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => handles(page)).toEqual(moved)
})

test('a geometry change from the app takes the box along', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('a')
  await page.waitForTimeout(300)
  const before = await handles(page)
  await page.evaluate((ring) => window.__elementEditorTest!.dataStore.getState().updateFeature('a', {
    geometry: { type: 'Polygon', coordinates: [ring.map(([lng, lat]) => [lng + 0.01, lat])] },
  } as never), RING)
  await expect.poll(async () => (await handles(page))[0][0]).toBeGreaterThan(before[0][0])
})
