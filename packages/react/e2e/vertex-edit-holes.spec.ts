/**
 * Point editing on an area with a hole changes the outline and keeps the hole.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const HOLE = [[2.33, 48.86], [2.35, 48.86], [2.35, 48.85], [2.33, 48.85], [2.33, 48.86]]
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

const rings = (page: Page, id: string) => page.evaluate((fid) =>
  window.__elementEditorTest!.dataStore.getState().features.find((f) => f.id === fid)!.geometry.coordinates as number[][][], id)

async function editPoints(page: Page) {
  await open(page, area('a', [RING, HOLE]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('Enter')
  await expect(page.locator('.elm-vertex').first()).toBeVisible()
}
const undoSteps = (page: Page) => page.evaluate(() => window.__elementEditorTest!.dataStore.getState().undoStack.length)

test('dragging a corner keeps the hole', async ({ page }) => {
  await editPoints(page)
  const p = await screenPoint(page, 2.32, 48.87)
  await drag(page, p, { x: p.x - 30, y: p.y - 20 })
  const after = await rings(page, 'a')
  expect(after[0][0]).not.toEqual(RING[0])
  expect(after[1]).toEqual(HOLE)
})

test('dragging an edge keeps the hole', async ({ page }) => {
  await editPoints(page)
  const p = await screenPoint(page, 2.36, 48.862)
  await drag(page, p, { x: p.x + 40, y: p.y })
  const after = await rings(page, 'a')
  expect(after[0]).toHaveLength(6)
  expect(after[1]).toEqual(HOLE)
})

test('deleting a selected corner keeps the hole', async ({ page }) => {
  await editPoints(page)
  const p = await screenPoint(page, 2.32, 48.87)
  await page.mouse.click(p.x, p.y)
  await page.waitForTimeout(100)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await rings(page, 'a'))[0].length).toBe(4)
  expect((await rings(page, 'a'))[1]).toEqual(HOLE)
})

test('a refused delete (too few points left) adds no undo step', async ({ page }) => {
  await editPoints(page)
  const before = await undoSteps(page)
  await page.keyboard.down('Shift')
  for (const [lng, lat] of RING.slice(0, 2)) {
    const p = await screenPoint(page, lng, lat)
    await page.mouse.click(p.x, p.y)
    await page.waitForTimeout(300)
  }
  await page.keyboard.up('Shift')
  await page.keyboard.press('Delete')
  await page.waitForTimeout(200)
  expect((await rings(page, 'a'))[0]).toHaveLength(5)
  expect(await undoSteps(page)).toBe(before)
})

test('simplifying points keeps the hole', async ({ page }) => {
  // A point halfway along the top edge: the only one simplify can take away.
  const ring = [RING[0], [2.34, 48.87], ...RING.slice(1)]
  await open(page, area('a', [ring, HOLE]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('Enter')
  await expect(page.locator('.elm-vertex').first()).toBeVisible()
  await page.keyboard.down('Shift')
  for (const [lng, lat] of ring.slice(0, 3)) {
    const p = await screenPoint(page, lng, lat)
    await page.mouse.click(p.x, p.y)
    await page.waitForTimeout(300)
  }
  await page.keyboard.up('Shift')
  await page.getByRole('button', { name: 'Simplify selected points' }).click()
  await expect.poll(async () => (await rings(page, 'a'))[0].length).toBe(5)
  expect((await rings(page, 'a'))[1]).toEqual(HOLE)
})
