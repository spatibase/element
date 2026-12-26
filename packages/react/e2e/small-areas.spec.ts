/**
 * An area whose corners are all close to its first point can still be drawn.
 */
import { test, expect, MAP, type Page } from './fixtures'
import { waitForMap, enableStayInTool } from './helpers'

async function open(page: Page) {
  await page.goto('/')
  await waitForMap(page)
  const b = (await page.locator(MAP).first().boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('the third click of a small triangle adds a point', async ({ page }) => {
  await enableStayInTool(page)
  const c = await open(page)
  await page.keyboard.press('g')
  for (const [dx, dy] of [[0, 0], [40, 0], [20, 30]]) {
    await page.mouse.move(c.x + dx, c.y + dy)
    await page.mouse.click(c.x + dx, c.y + dy)
    await page.waitForTimeout(350)
  }
  const drawn = () => page.evaluate(() => window.__elementEditorTest!.uiStore.getState().polygonInProgress.length)
  expect(await drawn()).toBe(3)
  // Back on the first point: closes, as before.
  await page.mouse.click(c.x + 1, c.y + 1)
  await page.waitForTimeout(200)
  expect(await drawn()).toBe(0)
  const ring = await page.evaluate(() => window.__elementEditorTest!.dataStore.getState().features[0].geometry.coordinates as number[][][])
  expect(ring[0]).toHaveLength(4)
})

test('with two points, a click on the first one adds nothing', async ({ page }) => {
  const c = await open(page)
  await page.keyboard.press('g')
  for (const [dx, dy] of [[0, 0], [90, 0], [2, 1]]) {
    await page.mouse.move(c.x + dx, c.y + dy)
    await page.mouse.click(c.x + dx, c.y + dy)
    await page.waitForTimeout(350)
  }
  expect(await page.evaluate(() => window.__elementEditorTest!.uiStore.getState().polygonInProgress.length)).toBe(2)
})
