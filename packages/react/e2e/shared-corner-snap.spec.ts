/**
 * Point editing with topological editing on: neighbours that move along with a dragged point are
 * no snap target, so a corner or an edge they share can be moved by less than the 15 px snap radius.
 * Everything else still snaps.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const area = (id: string, dLng = 0) =>
  ({ type: 'Feature', id, geometry: { type: 'Polygon', coordinates: [RING.map(([lng, lat]) => [lng + dLng, lat])] }, properties: { name: id } })
const point = (id: string, coordinates: number[]) =>
  ({ type: 'Feature', id, geometry: { type: 'Point', coordinates }, properties: { name: id } })

/** `a` in point editing, `b` its neighbour to the right: they share the edge at 2.36. */
async function open(page: Page, ...more: object[]) {
  await page.goto('/')
  await waitForMap(page)
  await page.locator(MAP).first().click()
  await importGeoJSON(page, JSON.stringify({ type: 'FeatureCollection', features: [area('a'), area('b', 0.04), ...more] }))
  await flyTo(page, [48.855, 2.36], 12)
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('Enter')
  await expect(page.locator('.elm-vertex').first()).toBeVisible()
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, beforeRelease?: () => Promise<void>) {
  await page.mouse.move(from.x, from.y, { steps: 3 })
  await page.mouse.down()
  // Out of the snap radius first, then back: the drag has started for sure.
  await page.mouse.move(to.x + 40, to.y - 40, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.waitForTimeout(80)
  await beforeRelease?.()
  await page.mouse.up()
  await page.waitForTimeout(200)
}

const ring = (page: Page, id: string) => page.evaluate((fid) =>
  (window.__elementEditorTest!.dataStore.getState().features.find((f) => f.id === fid)!.geometry.coordinates as number[][][])[0], id)

async function expectAt(page: Page, coord: number[], to: { x: number; y: number }) {
  const p = await screenPoint(page, coord[0], coord[1])
  expect(Math.abs(p.x - to.x)).toBeLessThan(2.5)
  expect(Math.abs(p.y - to.y)).toBeLessThan(2.5)
}

for (const [how, dx, dy] of [['away from both', 8, -6], ['along the shared edge', 1, 9]] as const) {
  test(`a shared corner can be moved a little ${how}, and the neighbour follows`, async ({ page }) => {
    await open(page)
    const p = await screenPoint(page, 2.36, 48.87)
    const to = { x: p.x + dx, y: p.y + dy }
    await drag(page, p, to)
    const corner = (await ring(page, 'a'))[1]
    await expectAt(page, corner, to)
    expect((await ring(page, 'b'))[0]).toEqual(corner)
  })
}

test('a midpoint of a shared edge can be moved a little, and the neighbour gets the point too', async ({ page }) => {
  await open(page)
  const p = await screenPoint(page, 2.36, 48.855)
  await page.mouse.move(p.x, p.y, { steps: 3 })
  await expect(page.locator('.elm-midpoint-marker:visible')).toHaveCount(1)
  const to = { x: p.x + 9, y: p.y - 4 }
  await drag(page, p, to)
  const added = (await ring(page, 'a'))[2]
  await expectAt(page, added, to)
  expect(await ring(page, 'b')).toContainEqual(added)
})

test('a point pulled out of a shared edge can land close to it', async ({ page }) => {
  await open(page)
  const p = await screenPoint(page, 2.36, 48.862) // beside the midpoint marker
  const to = { x: p.x + 9, y: p.y - 4 }
  await drag(page, p, to)
  const a = await ring(page, 'a')
  expect(a).toHaveLength(6)
  await expectAt(page, a[2], to)
  expect(await ring(page, 'b')).toContainEqual(a[2])
})

test('a shared corner still snaps to a feature that does not share it', async ({ page, engine }) => {
  test.skip(engine === 'maplibre', 'covered by point-editing-selection-snap.spec.ts')
  await open(page, point('p', [2.37, 48.88]))
  const target = await screenPoint(page, 2.37, 48.88)
  await drag(page, await screenPoint(page, 2.36, 48.87), { x: target.x + 6, y: target.y + 5 })
  expect((await ring(page, 'a'))[1]).toEqual([2.37, 48.88])
  expect((await ring(page, 'b'))[0]).toEqual([2.37, 48.88])
})

test('Cmd/Ctrl pressed after a point has snapped frees it', async ({ page, engine }) => {
  test.skip(engine === 'maplibre', 'covered by point-editing-selection-snap.spec.ts')
  await open(page, point('p', [2.30, 48.88]))
  const target = await screenPoint(page, 2.30, 48.88)
  const to = { x: target.x + 6, y: target.y + 5 }
  await drag(page, await screenPoint(page, 2.32, 48.87), to, async () => { await page.keyboard.down('ControlOrMeta') })
  await page.keyboard.up('ControlOrMeta')
  await expectAt(page, (await ring(page, 'a'))[0], to)
})

test('Cmd/Ctrl let go in another window (Cmd+Tab) no longer counts as held', async ({ page, engine }) => {
  await open(page, point('p', [2.37, 48.88]))
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }))
    window.dispatchEvent(new Event('blur')) // the key up goes to the other window
  })
  const target = await screenPoint(page, 2.37, 48.88)
  await drag(page, await screenPoint(page, 2.36, 48.87), { x: target.x + 6, y: target.y + 5 })
  const corner = (await ring(page, 'a'))[1]
  expect(corner).not.toEqual([2.36, 48.87])
  if (engine === 'leaflet') expect(corner).toEqual([2.37, 48.88])
  expect((await ring(page, 'b'))[0]).toEqual(corner)
})

test('with topological editing off a corner snaps back to the neighbour', async ({ page, engine }) => {
  test.skip(engine === 'maplibre', 'covered by point-editing-selection-snap.spec.ts')
  await page.addInitScript(() => localStorage.setItem('elm_topoEditEnabled', 'false'))
  await open(page)
  const p = await screenPoint(page, 2.36, 48.87)
  await drag(page, p, { x: p.x + 8, y: p.y - 6 })
  expect((await ring(page, 'a'))[1]).toEqual([2.36, 48.87])
})
