/** Hidden features, and those in a hidden group, are no snap target: nothing on the map explains the jump. */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller, featureCount } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const CORNER = [2.38, 48.88]
const area = { type: 'Feature', id: 'a', geometry: { type: 'Polygon', coordinates: [RING] }, properties: { name: 'a' } }
const target = { type: 'Feature', id: 't', geometry: { type: 'LineString', coordinates: [CORNER, [2.42, 48.88]] }, properties: { name: 't' } }

async function open(page: Page, hide: 'feature' | 'group' | 'nothing') {
  await page.goto('/')
  await waitForMap(page)
  await page.locator(MAP).first().click()
  await importGeoJSON(page, JSON.stringify({ type: 'FeatureCollection', features: [area, target] }))
  await flyTo(page, [48.86, 2.36], 12)
  await page.evaluate((hide) => {
    const ds = window.__elementEditorTest!.dataStore
    if (hide === 'feature') ds.getState().toggleFeatureHidden('t')
    if (hide === 'group') {
      ds.getState().addGroup('G')
      const g = ds.getState().groups[0].id
      ds.getState().moveFeatureToGroup('t', g)
      ds.getState().toggleGroupHidden(g)
    }
  }, hide)
  const p = await screenPoint(page, CORNER[0], CORNER[1])
  return { x: p.x - 6, y: p.y + 5 }
}

for (const hide of ['feature', 'group', 'nothing'] as const) {
  const snaps = hide === 'nothing'
  test(`hidden: ${hide}. A new point ${snaps ? 'snaps' : "doesn't snap"}`, async ({ page }) => {
    const near = await open(page, hide)
    await page.keyboard.press('p')
    await page.mouse.move(near.x, near.y, { steps: 5 })
    await page.waitForTimeout(100)
    await page.mouse.click(near.x, near.y)
    await expect.poll(() => featureCount(page)).toBe(3)
    const at = await page.evaluate(() => window.__elementEditorTest!.dataStore.getState().features.find((f) => f.geometry.type === 'Point')!.geometry.coordinates as number[])
    if (snaps) expect(at).toEqual(CORNER)
    else expect(at).not.toEqual(CORNER)
  })

  test(`hidden: ${hide}. A point pulled out of an edge ${snaps ? 'snaps' : "doesn't snap"}`, async ({ page }) => {
    const near = await open(page, hide)
    await storeCaller(page)('selectFeature', 'a')
    await page.locator(MAP).first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.elm-vertex').first()).toBeVisible()
    const edge = await screenPoint(page, 2.36, 48.862) // beside the midpoint marker
    await page.mouse.move(edge.x, edge.y, { steps: 3 })
    await page.mouse.down()
    await page.mouse.move(near.x, near.y, { steps: 8 })
    await page.waitForTimeout(100)
    await page.mouse.up()
    const ring = () => page.evaluate(() => (window.__elementEditorTest!.dataStore.getState().features.find((f) => f.id === 'a')!.geometry.coordinates as number[][][])[0])
    await expect.poll(async () => (await ring()).length).toBe(6)
    if (snaps) expect(await ring()).toContainEqual(CORNER)
    else expect(await ring()).not.toContainEqual(CORNER)
  })
}
