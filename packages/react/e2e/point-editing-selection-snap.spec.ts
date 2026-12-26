/**
 * Point editing: a dragged point snaps, and it ends when a second feature joins the selection.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller, selectedIds } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const area = (id: string, rings: number[][][], more: object = {}) =>
  ({ type: 'Feature', id, geometry: { type: 'Polygon', coordinates: rings }, properties: { name: id }, ...more })
const point = (id: string, coordinates: number[], more: object = {}) =>
  ({ type: 'Feature', id, geometry: { type: 'Point', coordinates }, properties: { name: id }, ...more })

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

async function editPoints(page: Page, id: string) {
  await storeCaller(page)('selectFeature', id)
  await page.keyboard.press('Enter')
  await expect(page.locator('.elm-vertex').first()).toBeVisible()
}

test('a dragged corner snaps to a nearby feature; Cmd/Ctrl drops it freely', async ({ page }) => {
  await open(page, area('a', [RING]), point('p', [2.30, 48.88]))
  await editPoints(page, 'a')
  const target = await screenPoint(page, 2.30, 48.88)
  const near = { x: target.x + 6, y: target.y + 5 }
  await drag(page, await screenPoint(page, 2.32, 48.87), near)
  expect((await rings(page, 'a'))[0][0]).toEqual([2.30, 48.88])

  await page.keyboard.down('ControlOrMeta')
  await drag(page, await screenPoint(page, 2.36, 48.87), near)
  await page.keyboard.up('ControlOrMeta')
  const free = (await rings(page, 'a'))[0][1]
  expect(free).not.toEqual([2.30, 48.88])
  expect(free[0]).toBeCloseTo(2.30, 2)
})

test('Shift+click on a second feature ends point editing, so a drag moves both', async ({ page }) => {
  await open(page, area('a', [RING]), area('b', [RING.map(([lng, lat]) => [lng + 0.05, lat])]))
  await editPoints(page, 'a')
  const p = await screenPoint(page, 2.39, 48.855)
  await page.keyboard.down('Shift')
  await page.mouse.click(p.x, p.y)
  await page.keyboard.up('Shift')
  await page.waitForTimeout(400)
  expect(await selectedIds(page)).toEqual(['a', 'b'])
  expect(await page.evaluate(() => window.__elementEditorTest!.uiStore.getState().vertexEditActive)).toBe(false)
  const before = [await rings(page, 'a'), await rings(page, 'b')]
  await drag(page, p, { x: p.x + 40, y: p.y + 30 })
  expect(await rings(page, 'a')).not.toEqual(before[0])
  expect(await rings(page, 'b')).not.toEqual(before[1])
})

test('a corner shared with a neighbour can be moved by less than the snap radius', async ({ page, engine }) => {
  test.skip(engine !== 'maplibre', 'on Leaflet a shared corner snaps back to the neighbour')
  await open(page, area('a', [RING]), area('b', [RING.map(([lng, lat]) => [lng + 0.04, lat])]))
  await editPoints(page, 'a')
  const p = await screenPoint(page, 2.36, 48.87)
  await drag(page, p, { x: p.x + 8, y: p.y - 6 })
  const corner = (await rings(page, 'a'))[0][1]
  expect(corner).not.toEqual([2.36, 48.87])
  expect((await rings(page, 'b'))[0][0]).toEqual(corner)
})

test('a dragged midpoint snaps to a nearby feature', async ({ page }) => {
  await open(page, area('a', [RING]), point('p', [2.34, 48.88]))
  await editPoints(page, 'a')
  const target = await screenPoint(page, 2.34, 48.88)
  const mid = await screenPoint(page, 2.34, 48.87)
  await page.mouse.move(mid.x, mid.y, { steps: 3 })
  await page.waitForTimeout(200)
  await drag(page, mid, { x: target.x + 6, y: target.y + 5 })
  expect((await rings(page, 'a'))[0][1]).toEqual([2.34, 48.88])
})
