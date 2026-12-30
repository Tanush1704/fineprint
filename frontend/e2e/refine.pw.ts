import { test, expect, type Page } from '@playwright/test'
const b = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function shot(p: Page, name: string) {
  await p.mouse.move(0, 0)
  await p.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  )
  await p.screenshot({ path: 'test-results/cp10/' + name + '.png' })
}
test('synthetic first visit through review, history, document, export and projects', async ({
  page: p,
}) => {
  await p.goto('/')
  await expect(p.getByLabel('Client request')).toBeVisible()
  await shot(p, 'input')
  await p.getByLabel('Client request').fill('Synthetic design project')
  let release!: () => void
  const hold = new Promise<void>((r) => (release = r))
  await p.route('**/analyse/verified', async (r) => {
    await hold
    await r.fulfill({
      status: 429,
      json: { detail: 'Provider limit reached. Wait or check free quota.' },
    })
  })
  await p.locator('form .primary').click()
  await expect(p.getByText(/Checking the request/)).toBeVisible()
  await shot(p, 'loading')
  release()
  await expect(p.getByRole('alert')).toBeVisible()
  await shot(p, 'error')
  await b(p, 'Willow Bakery').click()
  await p.getByText('Show alternatives').click()
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
    await p.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
    )
    const layout = await p.evaluate(() => {
      const frame = document.querySelector('.map')!.getBoundingClientRect()
      const labels = [...document.querySelectorAll('.label,.root-label')].map((e) =>
        e.getBoundingClientRect(),
      )
      const collisions = labels.filter((a, i) =>
        labels
          .slice(i + 1)
          .some(
            (z) => a.left < z.right && a.right > z.left && a.top < z.bottom && a.bottom > z.top,
          ),
      ).length
      return {
        collisions,
        clipped: labels.filter(
          (a) =>
            a.left < frame.left ||
            a.top < frame.top ||
            a.bottom > frame.bottom ||
            a.right > frame.right,
        ).length,
        overflow: document.body.scrollWidth - innerWidth,
      }
    })
    console.log(width, layout)
    expect(layout).toEqual({ collisions: 0, clipped: 0, overflow: 0 })
    await shot(p, 'tree-' + width)
  }
  if (!(await p.locator('aside').isVisible())) await b(p, 'Open inspector').click()
  await p.getByLabel('Catalogue, Confirmed').click()
  await shot(p, 'evidence')
  await b(p, 'Show Scope Ripple').click()
  await expect(p.getByText(/Direct · Online ordering/)).toBeVisible()
  await shot(p, 'ripple')
  await p.getByLabel('Design direction, Unclear').click()
  await shot(p, 'split')
  await p.getByLabel('Content, Unclear').click()
  await p.route('**/scope/interpretations', (r) =>
    r.fulfill({
      status: 502,
      json: {
        detail: 'Payment processing is a separate decision. Try a different interpretation.',
      },
    }),
  )
  await b(p, 'Explore interpretations').click()
  await expect(p.getByRole('alert')).toBeVisible()
  await shot(p, 'recovery')
  await expect(p.getByLabel('Other interpretation')).toBeVisible()
  await p.unroute('**/scope/interpretations')
  await p.getByLabel('Other interpretation').fill('Client supplies final text')
  await b(p, 'Add proposal').click()
  await expect(p.locator('.choice')).toContainText('Client supplies final text')
  await p.getByLabel('Client reply').fill('We choose WhatsApp ordering.')
  await b(p, 'Review reply').click()
  await expect(p.locator('.redline')).toContainText('Pending')
  await shot(p, 'redline')
  await b(p, 'Approve').click()
  await expect(p.locator('.redline')).toContainText('Accepted')
  await p.locator('.versions summary').click()
  await p
    .locator('.versions button')
    .filter({ hasText: 'v1 ·' })
    .click()
  await expect(p.locator('.historic')).toBeVisible()
  await shot(p, 'history')
  await b(p, 'Back to current').click()
  await expect(p.locator('.historic')).toHaveCount(0)
  await b(p, 'Document').click()
  await shot(p, 'document')
  await p.locator('.exportmenu summary').click()
  await shot(p, 'export')
  await p.pdf({ path: 'test-results/cp10/brief.pdf', preferCSSPageSize: true })
  await p.locator('.exportmenu summary').click()
  await b(p, 'Projects').click()
  await expect(p.locator('.projectrow')).toBeVisible()
  await shot(p, 'projects')
})

test('live CP10 synthetic client reply from a verified project', async ({ page: p, context }) => {
  test.skip(!process.env.CP10_VERIFIED)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { readFile } = await import('node:fs/promises')
  const state = JSON.parse(await readFile(process.env.CP10_VERIFIED!, 'utf8')).state
  const data = {
    format: 'fineprint-project',
    version: 1,
    demo: false,
    state,
    preferences: {
      width: 30,
      panel: true,
      full: false,
      evidence: false,
      review: false,
      alternatives: true,
      branches: [],
      fold: null,
      selected: null,
      reply: '',
      questionVersion: 0,
    },
  }
  await p.goto('/#projects')
  await p.locator('input[type=file]').setInputFiles({
    name: 'florist.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  await b(p, 'Copy all').click()
  expect(await p.evaluate(() => navigator.clipboard.readText())).toContain('1.')
  const composer = p.getByLabel('Client reply')
  await composer.fill('Please change the website to a five-page website.')
  const response = p.waitForResponse('**/scope/reply')
  const start = Date.now()
  await b(p, 'Review reply').click()
  const r = await response
  const body = await r.json()
  console.log(r.status(), Date.now() - start, body.usage, body.detail)
  expect(r.ok()).toBeTruthy()
  await expect(p.locator('.redline')).toContainText('Amendment · Pending')
  await shot(p, 'live-review')
  await b(p, 'Approve').click()
  await expect(p.locator('.redline')).toContainText('Accepted')
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  await p.reload()
  await expect(p.locator('.redline')).toContainText('Accepted')
  await b(p, 'Document').click()
  await expect(p.locator('.brief')).toContainText('five-page website')
  await p.locator('.exportmenu summary').click()
  const download = p.waitForEvent('download')
  await b(p, 'Download Markdown').click()
  expect(await readFile(await (await download).path(), 'utf8')).toContain('five')
  await shot(p, 'live-export')
})

test('phone sheet, keyboard navigation and reduced motion', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  await b(p, 'Willow Bakery').click()
  const leaf = p.getByLabel('Catalogue, Confirmed')
  await leaf.focus()
  await leaf.press('ArrowRight')
  await expect(leaf).not.toBeFocused()
  await leaf.press('Enter')
  await expect(b(p, 'Close inspector')).toBeFocused()
  await p.keyboard.press('Shift+Tab')
  await expect(p.getByRole('dialog').locator(':focus')).toHaveCount(1)
  await p.keyboard.press('Tab')
  await expect(b(p, 'Close inspector')).toBeFocused()
  await expect(p.getByRole('dialog')).toContainText('product catalogue')
  await shot(p, 'mobile-evidence')
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(p.locator('.map path').first()).toHaveCSS('transition-duration', '0s')
  await b(p, 'Document').click()
  await b(p, 'Edit Catalogue').click()
  await p.getByLabel('Scope wording').press('Escape')
  await shot(p, 'mobile-document')
  await p.locator('.exportmenu summary').click()
  await expect(b(p, 'Download Markdown')).toBeInViewport()
  await p.keyboard.press('Escape')
  await expect(p.locator('.exportmenu summary')).toBeFocused()
})

test('crowded workspace draft and all questions require no model calls', async ({
  page: p,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  let requests = 0
  p.on('request', (r) => {
    if (r.url().includes('/analyse/') || r.url().includes('/scope/')) requests++
  })
  await p.goto('/')
  await b(p, 'Crowded tree').click()
  await b(p, 'Fit to view').click()
  await b(p, 'Why?').click()
  await expect(p.locator('.rationale')).toContainText('Question list')
  await b(p, 'Copy all').click()
  const questions = await p.evaluate(() => navigator.clipboard.readText())
  expect(questions.split('\n').length).toBeGreaterThan(4)
  const input = p.getByLabel('Client reply')
  await input.pressSequentially('Synthetic draft')
  await expect(input).toHaveValue('Synthetic draft')
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  expect(requests).toBe(0)
  await shot(p, 'crowded')
})
