/**
 * A drag released over a panel or outside the map ends there; it does not stick to the pointer.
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

const state = (page: Page) => page.evaluate(() => {
  const t = window.__elementEditorTest!
  return {
    count: t.dataStore.getState().features.length,
    first: JSON.stringify(t.dataStore.getState().features[0].geometry),
    stroke: t.uiStore.getState().freehandPoints.length,
  }
})
/** A spot on the toolbar, above the map. */
async function toolbarSpot(page: Page) {
  const b = (await page.locator('[data-elm-shortcut="draw-line"]').first().boundingBox())!
  return { x: b.x + 5, y: b.y + 5 }
}
async function dragOntoToolbar(page: Page, from: { x: number; y: number }) {
  const to = await toolbarSpot(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 40, from.y + 20, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(200)
}

test('a feature drag commits on release and lets go', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.waitForTimeout(300)
  const from = await screenPoint(page, 2.34, 48.855)
  const before = await state(page)
  await dragOntoToolbar(page, from)
  const dropped = await state(page)
  expect(dropped.first).not.toBe(before.first)
  await page.mouse.move(from.x + 90, from.y + 90, { steps: 5 })
  await page.mouse.click(from.x + 90, from.y + 90)
  await page.waitForTimeout(200)
  expect((await state(page)).first).toBe(dropped.first)
})

test('a freehand stroke commits on release and stops', async ({ page }) => {
  await open(page, area('a', [RING]))
  await page.keyboard.press('f')
  const from = await screenPoint(page, 2.38, 48.86)
  await dragOntoToolbar(page, from)
  expect((await state(page)).count).toBe(2)
  await page.mouse.move(from.x, from.y, { steps: 5 })
  expect((await state(page)).stroke).toBe(0)
})

test('a rectangle draw commits on release', async ({ page }) => {
  await open(page, area('a', [RING]))
  await page.keyboard.press('r')
  await dragOntoToolbar(page, await screenPoint(page, 2.38, 48.86))
  expect((await state(page)).count).toBe(2)
})
