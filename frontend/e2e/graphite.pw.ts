import { test, expect } from '@playwright/test'

test('Graphite disclosure, lift, filtering, questions and timeline', async ({
  page: p,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  const shot = async (name: string) => {
    await p.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
    )
    await p.screenshot({ path: 'test-results/graphite/' + name + '.png' })
  }
  let calls = 0
  p.on('request', (r) => {
    if (/\/(analyse|scope)\//.test(r.url())) calls++
  })
  await p.goto('/')
  await b('Willow Bakery').click()
  await expect(p.locator('aside')).toHaveCount(0)
  const tabs = p.locator('.summary .groupHead')
  await expect(tabs.locator('strong')).toHaveText(['4', '5', '0'])
  await expect(p.locator('.summary [aria-expanded=true]')).toHaveCount(0)
  await p.mouse.move(1, 1)
  await shot('workspace')
  const leaf = p.getByLabel('Catalogue, Confirmed')
  const y = async () => (await leaf.boundingBox())!.y
  const resting = await y()
  await leaf.hover()
  await expect.poll(y).toBeLessThan(resting - 4)
  await expect(p.locator('path.hot').first()).toHaveCSS('stroke', 'rgb(105, 207, 255)')
  await shot('hover')
  const hovered = await y()
  await p.mouse.move(1, 1)
  await expect.poll(y).toBeCloseTo(resting, 0)
  await leaf.click()
  await expect(p.locator('aside')).toBeVisible()
  await expect(p.locator('.picked')).toHaveCount(1)
  await p.mouse.move(1, 1)
  await expect(p.locator('.trunk')).toHaveClass(/lit/)
  // Inspector opening changes the camera. Compare the selected and resting
  // endpoint in SVG coordinates rather than across different viewport sizes.
  expect(hovered).toBeLessThan(resting)
  await expect
    .poll(() =>
      p.evaluate(() => {
        const i = [...document.querySelectorAll('.sprig')].findIndex((n) =>
          n.classList.contains('picked'),
        )
        const hit = document.querySelectorAll<SVGPathElement>('.hit')[i]
        const limb = document.querySelectorAll<SVGPathElement>('.limb')[i]
        return (
          hit.getPointAtLength(hit.getTotalLength()).y -
          limb.getPointAtLength(limb.getTotalLength()).y
        )
      }),
    )
    .toBeGreaterThan(10)
  await p.getByText('Source evidence', { exact: true }).click()
  await expect(p.locator('blockquote')).toBeVisible()
  await shot('selected')
  await b('Close inspector').click()
  await tabs.nth(0).click()
  await expect(p.locator('.matches button')).toHaveCount(4)
  await tabs.nth(1).click()
  await expect(p.locator('.summary [aria-expanded=true]')).toHaveCount(1)
  await expect(p.locator('.matches button')).toHaveCount(5)
  await expect(p.locator('.map .faint').first()).toBeVisible()
  await shot('summary')
  await p.locator('.matches button', { hasText: 'Payment method' }).click()
  await expect(p.locator('.picked .label')).toHaveText('Payment method')
  await b('Close inspector').click()
  await tabs.nth(2).click()
  await tabs.nth(2).click()
  await expect(p.locator('.matches')).toHaveCount(0)
  await b('Next question').click()
  const question = await p.locator('.next>span').innerText()
  await b('Copy question').click()
  await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe(question)
  await b('Previous question').click()
  await expect(p.locator('.next>span')).not.toHaveText(question)
  for (let i = 0; i < 4; i++) await b('Next question').click()
  await b('Explore options').click()
  await expect(p.getByLabel('Split View')).toContainText('Custom lettering')
  await expect(p.locator('.map .label', { hasText: 'Custom lettering' })).toBeVisible()
  expect(calls).toBe(0)
  await b('History').click()
  await expect(p.locator('.versions button')).toBeVisible()
  await b('Close inspector').click()
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.getByLabel('Client reply')).toBeInViewport()
  await shot('mobile')
})

test('lowercase branding and transparent branch favicon', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('fineprint.')
  const mark = page.locator('.wordmark')
  await expect(mark).toHaveText('fineprint.')
  const icon = page.locator('link[rel="icon"]')
  await expect(icon).toHaveAttribute('href', '/favicon.svg')
  for (const size of [16, 32]) {
    const pixels = await icon.evaluate(async (link, size) => {
      const image = new Image(size, size)
      image.src = (link as HTMLLinkElement).href
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0, size, size)
      const data = ctx.getImageData(0, 0, size, size).data
      return { corner: data[3], opaque: data.filter((v, i) => i % 4 === 3 && v > 160).length }
    }, size)
    expect(pixels.corner).toBe(0)
    expect(pixels.opaque).toBeGreaterThan(size)
  }
  await page.getByRole('button', { name: 'Willow Bakery', exact: true }).click()
  await expect(page.locator('.desk .wordmark')).toHaveText('fineprint.')
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(page.locator('.library')).toBeVisible()
  await expect(mark).toHaveText('fineprint.')
})
