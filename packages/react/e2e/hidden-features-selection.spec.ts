/**
 * Features the user has hidden cannot be selected from the map with a box or with Tab.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller, selectedIds } from './helpers'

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

const FEATURES = [point('a', [2.33, 48.86]), point('ghost', [2.335, 48.857], { hidden: true }), point('b', [2.34, 48.855])]

test('a selection box skips a hidden feature', async ({ page }) => {
  await open(page, ...FEATURES)
  await storeCaller(page)('clearSelection')
  const from = await screenPoint(page, 2.325, 48.865)
  const to = await screenPoint(page, 2.345, 48.85)
  await page.keyboard.down('Shift')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect.poll(() => selectedIds(page)).toEqual(['a', 'b'])
})

test('Tab steps over hidden features and hidden groups', async ({ page }) => {
  await open(page, ...FEATURES, point('inHiddenGroup', [2.35, 48.85]))
  await page.evaluate(() => {
    const ds = window.__elementEditorTest!.dataStore
    ds.setState({
      groups: [{ id: 'g', name: 'g', hidden: true }],
      features: ds.getState().features.map((f) => (f.id === 'inHiddenGroup' ? { ...f, groupId: 'g' } : f)),
    } as never)
  })
  await storeCaller(page)('selectFeature', 'a')
  const seen: string[][] = []
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(150)
    seen.push(await selectedIds(page))
  }
  expect(seen).toEqual([['b'], ['a'], ['b']])
})
