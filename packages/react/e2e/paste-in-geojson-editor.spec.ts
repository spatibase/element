/**
 * Pasting GeoJSON into the GeoJSON editor or a table cell stays there; it adds no copy to the map.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, featureCount } from './helpers'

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

/** A paste event on the focused element; the system clipboard is not touched. */
const paste = (page: Page) => page.evaluate(() => {
  const data = new DataTransfer()
  data.setData('text/plain', JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} }))
  document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
})

test('a paste in the GeoJSON editor adds nothing to the map', async ({ page }) => {
  await open(page, point('a', [2.33, 48.86]))
  await page.evaluate(() => window.__elementEditorTest!.uiStore.setState({ codeModalOpen: true }))
  await page.locator('.cm-content').click()
  await paste(page)
  await page.waitForTimeout(200)
  expect(await featureCount(page)).toBe(1)
})

test('a paste with the map in use still adds the feature', async ({ page }) => {
  await open(page, point('a', [2.33, 48.86]))
  await paste(page)
  await expect.poll(() => featureCount(page)).toBe(2)
})
