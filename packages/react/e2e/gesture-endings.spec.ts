/**
 * What is left behind when a drag or a measurement ends: one undo step per change, none for a
 * feature deleted during its drag, no swallowed tap, no point editing.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, importGeoJSON, flyTo, screenPoint, storeCaller, selectedIds, featureCount, editingMode } from './helpers'

const RING = [[2.32, 48.87], [2.36, 48.87], [2.36, 48.84], [2.32, 48.84], [2.32, 48.87]]
const feature = (type: string, coordinates: unknown) => ({ type: 'Feature', id: 'a', geometry: { type, coordinates }, properties: { name: 'a' } })
const AREA = feature('Polygon', [RING])

async function open(page: Page, f: object = AREA) {
  await page.goto('/')
  await waitForMap(page)
  await page.locator(MAP).first().click()
  await importGeoJSON(page, JSON.stringify({ type: 'FeatureCollection', features: [f] }))
  await flyTo(page, [48.855, 2.34], 12)
  await storeCaller(page)('selectFeature', 'a')
  await page.waitForTimeout(400)
  return screenPoint(page, 2.34, 48.855)
}

const undoSteps = (page: Page) => page.evaluate(() => window.__elementEditorTest!.dataStore.getState().undoStack.length)
const geometry = (page: Page) => page.evaluate(() => JSON.stringify(window.__elementEditorTest!.dataStore.getState().features[0]?.geometry))

for (const [name, f] of [['area', AREA], ['multi-part area', feature('MultiPolygon', [[RING]])]] as const) {
  test(`${name}: a drag is one undo step, and none when the feature is deleted during it`, async ({ page }) => {
    const p = await open(page, f)
    const before = await geometry(page)
    const steps = await undoSteps(page)
    await page.mouse.move(p.x, p.y, { steps: 3 })
    await page.mouse.down()
    await page.mouse.move(p.x + 40, p.y + 30, { steps: 6 })
    await page.mouse.up()
    await page.waitForTimeout(200)
    expect(await geometry(page)).not.toBe(before)
    expect(await undoSteps(page)).toBe(steps + 1)

    await page.mouse.down()
    await page.mouse.move(p.x + 80, p.y + 30, { steps: 6 })
    await page.keyboard.press('Delete')
    expect(await featureCount(page)).toBe(0)
    await page.mouse.up()
    await page.waitForTimeout(200)
    expect(await undoSteps(page)).toBe(steps + 2) // the move and the delete
    await page.keyboard.press('ControlOrMeta+z')
    expect(await featureCount(page)).toBe(1)
  })
}

test('an Alt+drag copy is one undo step', async ({ page }) => {
  const p = await open(page)
  const steps = await undoSteps(page)
  await page.mouse.move(p.x, p.y, { steps: 3 })
  await page.keyboard.down('Alt')
  await page.mouse.down()
  await page.mouse.move(p.x + 60, p.y + 30, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect.poll(() => featureCount(page)).toBe(2)
  expect(await undoSteps(page)).toBe(steps + 1)
})

test('Enter finishes a measurement and leaves the selected area out of point editing', async ({ page }) => {
  const p = await open(page)
  await page.keyboard.press('m')
  await page.mouse.click(p.x - 150, p.y)
  await page.waitForTimeout(350)
  await page.mouse.click(p.x - 150, p.y + 120)
  await page.waitForTimeout(350)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__elementEditorTest!.uiStore.getState().completedMeasurements.length)).toBe(1)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.__elementEditorTest!.uiStore.getState().vertexEditActive)).toBe(false)
  // The next Enter edits its points, as ever.
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.__elementEditorTest!.uiStore.getState().vertexEditActive)).toBe(true)
})

test('with the measure tool on, Enter still works a focused button and a text field', async ({ page }) => {
  await open(page)
  await page.keyboard.press('m')
  await expect.poll(() => editingMode(page)).toBe('measure')
  await page.evaluate(() => window.__elementEditorTest!.uiStore.setState({ codeModalOpen: true }))
  const doc = () => page.evaluate(() => (document.querySelector('.cm-content') as any).cmTile.view.state.doc.lines as number)
  await page.locator('.cm-content').click()
  const lines = await doc()
  await page.keyboard.press('Enter')
  await expect.poll(doc).toBe(lines + 1)

  await page.locator('[data-elm-shortcut="draw-line"]').first().focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => editingMode(page)).toBe('draw-line')
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('the first tap on the empty map after moving a feature deselects it', async ({ page }) => {
    const p = await open(page)
    const before = await geometry(page)
    const cdp = await page.context().newCDPSession(page)
    const at = (i: number) => [{ x: p.x + i * 8, y: p.y + i * 5, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) })
      await page.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => geometry(page)).not.toBe(before)
    expect(await selectedIds(page)).toEqual(['a'])
    await page.waitForTimeout(400)
    await page.touchscreen.tap(p.x - 200, p.y + 150)
    await expect.poll(() => selectedIds(page)).toEqual([])
  })
})
