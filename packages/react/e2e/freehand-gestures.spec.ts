/**
 * Freehand: Space pans instead of drawing, Escape drops the stroke, and the map stays put under a stroke.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, enableStayInTool, importGeoJSON, flyTo, screenPoint } from './helpers'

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

const state = (page: Page) => page.evaluate(() => {
  const t = window.__elementEditorTest!
  const c = t.map.getCenter()
  return { count: t.dataStore.getState().features.length, center: [c.lng, c.lat], first: JSON.stringify(t.dataStore.getState().features[0]?.geometry) }
})

test('Space + drag pans the map and draws nothing', async ({ page }) => {
  await open(page, area('a', [RING]))
  await page.keyboard.press('f')
  const before = await state(page)
  const p = await screenPoint(page, 2.38, 48.86)
  await page.keyboard.down('Space')
  await drag(page, p, { x: p.x + 80, y: p.y + 40 })
  await page.keyboard.up('Space')
  await page.waitForTimeout(400)
  const after = await state(page)
  expect(after.count).toBe(1)
  expect(after.center).not.toEqual(before.center)
})

test('Escape during a stroke drops the whole stroke', async ({ page }) => {
  await open(page, area('a', [RING]))
  await page.keyboard.press('f')
  const p = await screenPoint(page, 2.38, 48.86)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x + 60, p.y + 30, { steps: 5 })
  await page.keyboard.press('Escape')
  await page.mouse.move(p.x + 80, p.y + 90, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  expect((await state(page)).count).toBe(1)
})

test('a stroke after a Cmd/Ctrl-drag of a feature does not pan the map', async ({ page }) => {
  await enableStayInTool(page)
  await open(page, area('a', [RING]))
  await page.keyboard.press('f')
  const p = await screenPoint(page, 2.34, 48.855)
  const start = await state(page)
  await page.keyboard.down('Meta')
  await drag(page, p, { x: p.x + 30, y: p.y + 20 })
  await page.keyboard.up('Meta')
  await page.waitForTimeout(400)
  const moved = await state(page)
  expect(moved.first).not.toBe(start.first)
  expect(moved.count).toBe(1)
  await drag(page, { x: p.x - 30, y: p.y - 40 }, { x: p.x + 40, y: p.y + 30 })
  await page.waitForTimeout(300)
  const drawn = await state(page)
  expect(drawn.count).toBe(2)
  expect(drawn.center).toEqual(moved.center)
})
