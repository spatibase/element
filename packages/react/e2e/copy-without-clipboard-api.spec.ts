/**
 * Cmd+C where the async clipboard API is missing (plain http) or refused (an iframe without
 * `clipboard-write`): the selection still reaches the system clipboard, so Cmd+V pastes it and not
 * the GeoJSON that was copied before.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, storeCaller } from './helpers'

const point = (name: string, x: number) => ({ type: 'Feature', id: name, geometry: { type: 'Point', coordinates: [x, 48.85] }, properties: { name } })
const fc = (...features: object[]) => JSON.stringify({ type: 'FeatureCollection', features })
const names = (page: Page) => page.evaluate(() => window.__elementEditorTest!.dataStore.getState().features.map((f) => f.properties.name))

for (const how of ['refused', 'missing'] as const) {
  test(`the selection is copied when the clipboard API is ${how}`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    await waitForMap(page)
    await page.locator(MAP).first().click()
    await importGeoJSON(page, fc(point('Mine', 2.34)))
    await page.evaluate((old) => navigator.clipboard.writeText(old), fc(point('Older', 2.35)))
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Older')
    await page.evaluate((how) => {
      if (how === 'missing') Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      else navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'))
    }, how)

    await storeCaller(page)('selectFeature', 'Mine')
    await page.keyboard.press('ControlOrMeta+c')
    await page.waitForTimeout(200)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => names(page)).toEqual(['Mine', 'Mine (copy)'])
  })
}
