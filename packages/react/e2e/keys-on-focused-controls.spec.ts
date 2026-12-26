/**
 * Space and Enter on a control reached with the keyboard work that control, not the map.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller, editingMode } from './helpers'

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

const vertexEdit = (page: Page) => page.evaluate(() => window.__elementEditorTest!.uiStore.getState().vertexEditActive)
/** Focus the Line tool the way the keyboard does (focus shown). */
async function focusLineTool(page: Page) {
  await page.keyboard.press('Shift')
  await page.locator('[data-elm-shortcut="draw-line"]').first().focus()
}

for (const key of ['Space', 'Enter']) {
  test(`${key} on a focused tool button presses it, also with a feature selected`, async ({ page }) => {
    await open(page, area('a', [RING]))
    await storeCaller(page)('selectFeature', 'a')
    await focusLineTool(page)
    await page.keyboard.press(key)
    await expect.poll(() => editingMode(page)).toBe('draw-line')
    expect(await vertexEdit(page)).toBe(false)
  })
}

test('Space still pans after the tool was picked with the mouse', async ({ page }) => {
  await open(page, area('a', [RING]))
  await page.locator('[data-elm-shortcut="draw-line"]').first().click()
  expect(await editingMode(page)).toBe('draw-line')
  await page.keyboard.press('Space')
  await page.waitForTimeout(100)
  expect(await editingMode(page)).toBe('draw-line')
})

test('Enter in a table cell edits the cell', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('t')
  await page.locator('[role=gridcell]').nth(2).click()
  await page.keyboard.press('Enter')
  await expect(page.locator('[role=gridcell] input.rdg-text-editor')).toBeFocused()
  expect(await vertexEdit(page)).toBe(false)
})

test('Backspace in the GeoJSON editor keeps the selected points', async ({ page }) => {
  await open(page, area('a', [RING]))
  await storeCaller(page)('selectFeature', 'a')
  await page.keyboard.press('Enter')
  const corner = await screenPoint(page, 2.32, 48.87)
  await page.mouse.click(corner.x, corner.y)
  await page.waitForTimeout(200)
  await page.evaluate(() => window.__elementEditorTest!.uiStore.setState({ codeModalOpen: true }))
  await page.locator('.cm-content').click()
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(200)
  expect(await vertexEdit(page)).toBe(true)
  const ring = await page.evaluate(() => (window.__elementEditorTest!.dataStore.getState().features[0].geometry.coordinates as number[][][])[0])
  expect(ring).toHaveLength(5)
})
