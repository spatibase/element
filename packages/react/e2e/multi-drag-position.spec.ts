/**
 * Dragging several selected features drops them where the pointer let go, at any latitude.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller } from './helpers'

const square = (id: string, w: number) => ({
  type: 'Feature', id, properties: { name: id },
  geometry: { type: 'Polygon', coordinates: [[[w, 48.87], [w + 0.01, 48.87], [w + 0.01, 48.86], [w, 48.86], [w, 48.87]]] },
})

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

for (const mode of ['visual', 'spatial'] as const) {
  test(`a drag down moves the selection by the dragged distance (${mode} mode)`, async ({ page }) => {
    await open(page, square('a', 2.32), square('b', 2.34))
    await page.evaluate((m) => window.__elementEditorTest!.dataStore.getState().setGeometryMode(m), mode)
    await storeCaller(page)('setSelection', ['a', 'b'])
    await page.waitForTimeout(300)
    await drag(page, await screenPoint(page, 2.325, 48.865), await screenPoint(page, 2.335, 48.845))
    for (const [id, lng] of [['a', 2.33], ['b', 2.35]] as const) {
      const [first] = (await rings(page, id))[0]
      expect(first[0]).toBeCloseTo(lng, 3)
      expect(first[1]).toBeCloseTo(48.85, 3)
    }
  })
}
