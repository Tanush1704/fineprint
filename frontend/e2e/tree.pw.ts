import { test, expect, type Page } from '@playwright/test'
const shot = async (page: Page, name: string) => {
  await page.mouse.move(1, 1)
  if (await page.locator('.map').count()) {
    const outside = await page.locator('.map').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return Array.from(el.querySelectorAll('.label,.ring,.bud,.root-label'))
        .filter((n) => {
          const b = n.getBoundingClientRect()
          return b.left < r.left || b.right > r.right || b.top < r.top || b.bottom > r.bottom
        })
        .map((n) => n.outerHTML)
    })
    expect(outside).toEqual([])
  }
  await page.screenshot({ path: 'test-results/screenshots/' + name + '.png' })
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
})
test('workspace', async ({ page }) => {
  await expect(page.getByText('Analyse request')).toBeDisabled()
  await shot(page, '01-input')
  await page.getByText('Willow Bakery', { exact: true }).click()
  await page.getByText('Show alternatives').click()
  await expect(page.locator('.map .Inactive')).toHaveCount(2)
  await shot(page, '03-mixed')
  const leaf = page.getByRole('button', { name: 'Catalogue, Confirmed' })
  await leaf.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('blockquote')).toHaveText('product catalogue')
  await page.getByText('Show Scope Ripple').click()
  await expect(page.getByText(/Direct · Online ordering/)).toBeVisible()
  await shot(page, '04-evidence')
  await page.getByText('Show alternatives').click()
  await expect(page.locator('.map .Inactive')).toHaveCount(0)
  await expect(leaf).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Collapse Online ordering').click()
  await expect(page.getByLabel('Cart & checkout, Confirmed')).toHaveCount(0)
  await page.getByLabel('Expand Online ordering').click()
  await page.getByLabel('Close inspector').click()
  await page.getByLabel('Open inspector').click()
  const divider = page.getByRole('separator')
  await divider.press('ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '32')
  const map = page.locator('.map')
  const world = map.locator(':scope > g')
  await page.getByLabel('Fit to view').click()
  const before = await world.getAttribute('transform')
  await page.getByLabel('Zoom in').click()
  await expect(world).not.toHaveAttribute('transform', before!)
  await page.getByLabel('Zoom out').click()
  await page.getByLabel('Reset view').click()
  const reset = await world.getAttribute('transform')
  const bounds = (await map.boundingBox())!
  await page.mouse.move(bounds.x + 50, bounds.y + 40)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 96, bounds.y + 80)
  await page.mouse.up()
  await expect(world).not.toHaveAttribute('transform', reset!)
  await map.press('Home')
  await expect(world).toHaveAttribute('transform', before!)
  await map.press('ArrowRight')
  await expect(world).not.toHaveAttribute('transform', before!)
  await page.mouse.wheel(0, -90)
  await expect(page.locator('output')).not.toHaveText('100%')
  await page.getByText('Original request').click()
  await expect(page.locator('.request div')).toContainText('Willow Bakery')
  const submitted = page.waitForRequest('**/scope/ripple')
  await page.getByText('Hide Scope Ripple').click()
  await page.getByText('Show Scope Ripple').click()
  expect((await submitted).postDataJSON().state).toEqual(
    (await (await page.request.get('/synthetic-mixed.json')).json()).state,
  )
})
test('crowded', async ({ page }) => {
  await page.getByText('Crowded tree').click()
  await page.getByLabel('Fit to view').click()
  await shot(page, '05-crowded')
})
test('phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText('Willow Bakery', { exact: true }).click()
  await expect(page.locator('.map')).toBeVisible()
  await shot(page, '06-narrow')
  await page.getByLabel('Launch date, Conflict').click()
  await expect(page.locator('blockquote')).toHaveCount(2)
  await page.getByLabel('Close inspector').click()
  await expect(page.locator('.picked')).toHaveCount(1)
})
test('live Groq', async ({ page }) => {
  test.skip(process.env.LIVE_GROQ !== '1')
  test.setTimeout(70000)
  await page.getByLabel('Project name').fill('Studio North')
  await page.getByLabel('Client request').fill('Build a modern website quickly.')
  const response = page.waitForResponse('**/analyse/verified', { timeout: 56000 })
  const start = Date.now()
  await page.getByText('Analyse request').click()
  const r = await response
  expect(r.status()).toBe(200)
  const data = await r.json()
  console.log(
    Date.now() - start,
    data.partial,
    data.verification,
    data.extraction.usage,
    data.workspace.nodes.map((n) => [n.label, n.requirement?.classification]),
  )
  await expect(page.locator('.map .Confirmed')).not.toHaveCount(0)
  await shot(page, '02-live')
})
for (const scenario of ['offline', 'quota', 'partial', 'empty', 'invalid']) {
  test('simulated ' + scenario, async ({ page }) => {
    const fixture = await (await page.request.get('/synthetic-mixed.json')).json()
    const view = fixture.workspace
    await page.route('**/analyse/verified', async (route) => {
      if (scenario === 'offline') return route.abort()
      if (scenario === 'quota')
        return route.fulfill({ status: 429, json: { detail: 'Provider limit reached.' } })
      if (scenario === 'partial') view.partial = true
      if (scenario === 'invalid') view.nodes = []
      if (scenario === 'empty') {
        view.nodes = [{ ...view.nodes[0], child_ids: [] }]
        Object.assign(view, {
          links: [],
          deliverables: [],
          exclusions: [],
          open_decisions: 0,
          decisions: [],
          next_question: null,
        })
      }
      return route.fulfill({ json: fixture })
    })
    await page.getByLabel('Client request').fill('Synthetic test')
    await page.getByText('Analyse request').click()
    if (scenario === 'partial')
      await expect(page.getByRole('alert')).toContainText('Partial analysis')
    else if (scenario === 'empty') await expect(page.locator('.empty')).toBeVisible()
    else {
      await expect(page.getByRole('alert')).toContainText(
        scenario === 'quota'
          ? 'Provider limit'
          : scenario === 'invalid'
            ? 'Missing project root'
            : 'Cannot reach',
      )
      await expect(page.getByLabel('Client request')).toHaveValue('Synthetic test')
      await expect(page.locator('.map')).toHaveCount(0)
    }
  })
}

test('client decisions exclude separate human reviews', async ({ page }) => {
  const fixture = await (await page.request.get('/synthetic-mixed.json')).json()
  const view = fixture.workspace
  view.decisions = view.decisions.slice(0, 3)
  view.open_decisions = view.decisions.length
  await page.route('**/analyse/verified', (route) => route.fulfill({ json: fixture }))
  await page.getByLabel('Client request').fill('Synthetic review grouping')
  await page.getByText('Analyse request').click()
  await expect(page.locator('.count')).toHaveText('3 decisions open')
  await expect(page.locator('.review-count')).toHaveText('2 awaiting review')
  await page.getByLabel('Open inspector').click()
  await expect(page.locator('.decisions .line')).toHaveCount(3)
  await expect(
    page.locator('aside').getByText('Needs review').locator('..').locator('.line'),
  ).toHaveCount(2)
})

test('expanded request stays in frame after reset and inspection', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')
  await page.getByText('Willow Bakery', { exact: true }).click()
  await page.locator('.request summary').click()
  await page.getByLabel('Zoom in').click()
  await page.getByLabel('Reset view').click()
  const clipped = () =>
    page.locator('.map').evaluate((svg) => {
      const frame = svg.getBoundingClientRect()
      return [...svg.querySelectorAll('.label,.root-label,.limb,.trunk')].filter((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.top < frame.top ||
          r.bottom > frame.bottom ||
          r.left < frame.left ||
          r.right > frame.right
        )
      }).length
    })
  await expect.poll(clipped).toBe(0)
  await page.locator('.sprig [aria-pressed]').first().click()
  await expect.poll(clipped).toBe(0)
})
