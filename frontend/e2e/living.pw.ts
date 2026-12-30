import { test, expect, type Page } from '@playwright/test'

async function capture(p: Page, name: string) {
  await p.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))),
  )
  await p.screenshot({ path: 'test-results/living/' + name + '.png' })
}
test('whole branch, persistent selection, accordions and manual folds', async ({ page: p }) => {
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await b('Willow Bakery').click()
  const leaves = p.locator('.map .sprig')
  await expect(leaves).toHaveCount(9)
  await p.mouse.move(1, 1)
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  await capture(p, 'workspace')
  const index = await leaves.evaluateAll((nodes) =>
    nodes.findIndex((n) => n.querySelector('.label')?.textContent === 'Catalogue'),
  )
  const hit = p.locator('.hit').nth(index)
  const limb = p.locator('.limb').nth(index)
  const mid = await hit.evaluate((e: SVGPathElement) => {
    const m = e.getPointAtLength(e.getTotalLength() / 2).matrixTransform(e.getScreenCTM()!)
    return [m.x, m.y]
  })
  await p.mouse.move(mid[0], mid[1])
  await expect(limb).toHaveClass(/hot/)
  await capture(p, 'branch')
  const lifted = await limb.getAttribute('d')
  expect(lifted).not.toEqual(await hit.getAttribute('d'))
  for (const marker of ['.ending', '.label']) {
    await leaves.nth(index).locator(marker).hover()
    await expect(limb).toHaveClass(/hot/)
    expect(await limb.getAttribute('d')).toEqual(lifted)
  }
  await p.mouse.click(mid[0], mid[1])
  await p.mouse.move(2, 2)
  await expect(leaves.nth(index)).toHaveClass(/picked/)
  await expect(limb).toHaveClass(/hot/)
  await expect(p.locator('aside .claim')).toHaveText('Catalogue')
  await capture(p, 'picked')
  const cam = () => p.locator('.map>g').getAttribute('transform')
  const tabs = p.locator('.groupHead')
  const initial = await cam()
  await tabs.first().click()
  await expect(p.locator('.matches h3').first()).toBeVisible()
  expect(await cam()).toEqual(initial)
  await b('Close inspector').click()
  await p.mouse.move(1, 1)
  await p.locator('.map').press('Escape')
  await tabs.first().click()
  await p.mouse.move(1, 1)
  await capture(p, 'confirmed')
  const before = await cam()
  await tabs.nth(1).click()
  await p.mouse.move(1, 1)
  await capture(p, 'decisions')
  expect(await cam()).toEqual(before)
  const row = p.locator('.matches button', { hasText: 'Payment method' })
  await row.hover()
  await expect(p.locator('.sprig.emphasis .label', { hasText: 'Payment method' })).toBeVisible()
  await expect(p.locator('.limb.hot').count()).resolves.toBeGreaterThanOrEqual(3)
  await row.click()
  await expect(p.locator('aside .claim')).toHaveText('Payment method')
  await b('Close inspector').click()
  await tabs.nth(2).click()
  await capture(p, 'empty-review')
  await b('Hide sidebar').click()
  await b('Collapse all').click()
  await expect(leaves).toHaveCount(5)
  await b('Expand all').click()
  await expect(leaves).toHaveCount(9)
  await p.locator('.map').press('Escape')
  await p.getByLabel('Node legend').click()
  await capture(p, 'legend')
  await p.keyboard.press('Escape')
  await expect(p.locator('.keymap>div')).toBeHidden()
  await expect(p.locator('.map [data-kind=Confirmed]')).toHaveCount(4)
  await expect(p.locator('.map [data-kind=Missing]')).toHaveCount(2)
  await expect(p.locator('.map [data-kind=Unclear]')).toHaveCount(2)
  await expect(p.locator('.map [data-kind=Conflict]')).toHaveCount(1)
  await p.getByText('Show alternatives').click()
  await expect(p.locator('.map [data-kind=Inactive]')).toHaveCount(2)
  await expect(p.locator('.map [data-kind=Proposal]')).toHaveCount(1)
})

test('review-only fixture and accessible drawer', async ({ page: p }) => {
  const data = await (await p.request.get('/synthetic-mixed.json')).json()
  data.workspace.decisions = data.workspace.decisions.slice(2)
  data.workspace.open_decisions = 3
  await p.route('**/analyse/verified', (r) => r.fulfill({ json: data }))
  await p.goto('/')
  await p.getByLabel('Project name').fill('Synthetic review grouping')
  await p.getByLabel('Client request').fill('Synthetic review grouping')
  await p.locator('form .primary').click()
  await expect(p.locator('.groupHead strong')).toHaveText(['4', '3', '2'])
  await p.locator('.groupHead').nth(2).click()
  await expect(p.locator('.map [data-kind="Needs review"]')).toHaveCount(2)
  await expect(p.locator('.matches button')).toHaveCount(2)
  await capture(p, 'review')
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.locator('.scopeRail')).toHaveCount(0)
  await p.getByLabel('Open project scope').press('Enter')
  await p.locator('.groupHead').first().press('Enter')
  await capture(p, 'drawer')
  await p.keyboard.press('Escape')
  await expect(p.locator('.scopeRail')).toHaveCount(0)
  await expect(p.getByLabel('Client reply')).toBeInViewport()
  await p.mouse.move(1, 1)
  await capture(p, 'phone')
})
test('dense scope remains open at readable phone scale', async ({ page: p }) => {
  await p.goto('/')
  await p.getByText('Crowded tree').click()
  await expect(p.locator('.sprig')).toHaveCount(36)
  await capture(p, 'dense')
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.locator('.treePort.tall')).toHaveCount(1)
  await expect(p.locator('output')).toHaveText('90%')
  await expect(p.locator('.sprig')).toHaveCount(36)
  await capture(p, 'dense-phone')
  await p.getByLabel('Fit to view').click()
  await expect(p.locator('.treePort.tall')).toHaveCount(0)
})

test('overlapping hit areas resolve the nearest curve in dense and narrow layouts', async ({
  page: p,
}) => {
  await p.goto('/')
  await p.getByText('Crowded tree').click()
  await expect(p.locator('.hit')).toHaveCount(36)
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: 844 })
    await p.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    const missed = await p.evaluate(async () => {
      const errors: number[] = []
      const paths = Array.from(document.querySelectorAll<SVGPathElement>('.hit'))
      const port = document.querySelector('.treePort')!
      for (const [i, path] of paths.entries()) {
        const mid = path.getPointAtLength(path.getTotalLength() / 2)
        const xy = () => mid.matrixTransform(path.getScreenCTM()!)
        const frame = port.getBoundingClientRect()
        if (port.scrollHeight > port.clientHeight)
          port.scrollTop += xy().y - frame.top - frame.height / 2
        const { x, y } = xy()
        const el = document.elementFromPoint(x, y)
        el?.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerType: 'mouse',
            clientX: x,
            clientY: y,
          }),
        )
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const tip = document.querySelectorAll<SVGPathElement>('.limb')[i]
        // A highlighted ancestor alone is not a match. Only the hovered tip lifts.
        if (!tip.classList.contains('hot') || tip.getAttribute('d') === path.getAttribute('d'))
          errors.push(i)
      }
      return errors
    })
    expect(missed).toEqual([])
  }
})
