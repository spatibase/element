/**
 * Backspace / Delete takes back the last point of a draw; the selected feature stays.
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
  const ui = t.uiStore.getState()
  return {
    features: t.dataStore.getState().features.length,
    drawn: ui.polygonInProgress.length + ui.lineInProgress.length + ui.measurePoints.length,
  }
})

for (const [name, key] of [['cut hole', 'h'], ['slice', 'j'], ['measure', 'm']] as const) {
  test(`${name}: Backspace removes the last point, not the selected area`, async ({ page }) => {
    await open(page, area('a', [RING]))
    await storeCaller(page)('selectFeature', 'a')
    await page.keyboard.press(key)
    // Beside the area (no tool needs the points inside it to place them).
    for (const lng of [2.38, 2.40]) {
      const p = await screenPoint(page, lng, 48.86)
      await page.mouse.move(p.x, p.y)
      await page.mouse.click(p.x, p.y)
      await page.waitForTimeout(350)
    }
    expect(await state(page)).toEqual({ features: 1, drawn: 2 })
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(100)
    expect(await state(page)).toEqual({ features: 1, drawn: 1 })
    await page.keyboard.press('Delete')
    await page.waitForTimeout(100)
    expect(await state(page)).toEqual({ features: 1, drawn: 0 })
  })
}

test('Delete removes the selected measurement, not the selected area', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('m')
  for (const lng of [2.38, 2.40]) {
    const p = await screenPoint(page, lng, 48.86)
    await page.mouse.move(p.x, p.y)
    await page.mouse.click(p.x, p.y)
    await page.waitForTimeout(350)
  }
  const end = await screenPoint(page, 2.39, 48.85)
  await page.mouse.dblclick(end.x, end.y) // finishes the measurement and selects it
  const measurements = () => page.evaluate(() => window.__elementEditorTest!.uiStore.getState().completedMeasurements.length)
  await expect.poll(measurements).toBe(1)
  await page.keyboard.press('Delete')
  await expect.poll(measurements).toBe(0)
  expect((await state(page)).features).toBe(1)
})
