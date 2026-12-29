import { test, expect, type Page } from '@playwright/test'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function shot(p: Page, name: string) {
  await p.mouse.move(1, 1)
  const clipped = await p.locator('.map').evaluate((map) => {
    const frame = map.getBoundingClientRect()
    const labels = Array.from(map.querySelectorAll('.label')).map((l) => l.getBoundingClientRect())
    return labels.some(
      (a, i) =>
        a.left < frame.left ||
        a.right > frame.right ||
        a.top < frame.top ||
        a.bottom > frame.bottom ||
        labels
          .slice(i + 1)
          .some(
            (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
          ),
    )
  })
  expect(clipped).toBe(false)
  await p.screenshot({ path: 'test-results/cp07/' + name + '.png' })
}
for (const [name, text, topic] of [
  [
    'Florist',
    "We need a modern website for our shop where customers can browse flowers and view prices. We're not sure about ordering methods yet.",
    'Ordering methods',
  ],
  [
    'School',
    "We need a clean portal for our school where students can view courses and download materials. We're unsure about certificates yet.",
    'Certificates',
  ],
]) {
  test('live split ' + name, async ({ page: p }) => {
    test.skip(process.env.SPLIT_CASE !== name)
    test.setTimeout(80000)
    let calls = 0
    p.on('request', (r) => {
      if (r.url().endsWith('/scope/interpretations') && r.postDataJSON().action === 'explore')
        calls++
    })
    await p.goto('/')
    await p.getByLabel('Project name').fill(name)
    await p.getByLabel('Client request').fill(text)
    const a = p.waitForResponse('**/analyse/verified', { timeout: 55000 })
    await btn(p, 'Build scope tree').click()
    const analysis = await (await a).json()
    console.log(
      name,
      analysis.extraction?.usage,
      analysis.verification,
      analysis.workspace?.nodes.map((n) => n.label),
      analysis.detail,
    )
    const parent = p.getByLabel(topic + ', Unclear')
    await expect(parent).toBeVisible()
    await parent.press('Enter')
    if (name === 'Florist') await shot(p, 'before')
    expect(calls).toBe(0)
    const result = p.waitForResponse('**/scope/interpretations')
    const start = Date.now()
    await btn(p, 'Explore interpretations').click()
    const response = await result
    const data = await response.json()
    console.log(
      response.status(),
      Date.now() - start,
      data.usage,
      data.detail,
      data.workspace?.groups,
      data.workspace?.nodes.filter((n) => n.option).map((n) => [n.label, n.option.impact]),
    )
    expect(response.status()).toBe(200)
    const choices = p.locator('.choice')
    await expect(choices.first()).toBeVisible()
    expect(await choices.count()).toBeGreaterThanOrEqual(2)
    await expect(p.locator('.map .Proposed')).toHaveCount(await choices.count())
    if (name === 'Florist') await shot(p, 'expanded')
    await p.locator('.choice summary').first().click()
    await p.locator('.split').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await shot(p, name === 'Florist' ? 'comparison' : 'school')
    await p.locator('.choice summary').first().click()
    await p.getByLabel('Collapse ' + topic).click()
    await p.getByLabel('Expand ' + topic).click()
    await btn(p, 'Document').click()
    await btn(p, 'Tree').click()
    await parent.press('Enter')
    await expect(btn(p, 'Explore interpretations')).toHaveCount(0)
    const select = p.waitForResponse('**/scope/interpretations')
    await p
      .getByRole('button', { name: /^Prefer / })
      .first()
      .press('Enter')
    const picked = await (await select).json()
    expect(picked.usage).toBeNull()
    expect(picked.workspace.deliverables).toEqual(analysis.workspace.deliverables)
    await expect(p.locator('.preferred.choice')).toHaveCount(1)
    await expect(p.locator('.map .preferred')).toHaveCount(1)
    if (name === 'Florist') {
      await shot(p, 'preferred')
      await btn(p, 'Hide Scope Ripple').scrollIntoViewIfNeeded()
      await shot(p, 'ripple')
      if (!(await p.locator('.choice.Inactive').count())) {
        await p
          .getByRole('button', { name: /^Set aside / })
          .last()
          .click()
      }
      await expect(p.locator('.map .Inactive').first()).toBeVisible()
      await p.locator('.choice.Inactive').first().scrollIntoViewIfNeeded()
      await shot(p, 'inactive')
      await btn(p, 'Brief').click()
      await expect(p.getByText('Preferred interpretations')).toBeVisible()
      await p.getByText('Preferred interpretations').scrollIntoViewIfNeeded()
      await shot(p, 'brief')
    }
    expect(calls).toBe(1)
  })
}

test('manual branch, deterministic ripple, edit invalidation and independent work', async ({
  page: p,
}) => {
  await p.goto('/')
  const actions: string[] = []
  p.on('request', (r) => {
    if (r.url().endsWith('/scope/interpretations')) actions.push(r.postDataJSON().action)
  })
  await btn(p, 'Willow Bakery').click()
  await p.getByLabel('Catalogue, Confirmed').click()
  await expect(btn(p, 'Explore interpretations')).toHaveCount(0)
  await p.getByLabel('Content, Unclear').click()
  await p.locator('.other summary').click()
  await p.getByLabel('Other interpretation').fill('Client writes all copy')
  await btn(p, 'Add proposal').click()
  await btn(p, 'Prefer Client writes all copy').press('Enter')
  await expect(p.getByText(/Direct · Product photos/)).toBeVisible()
  await btn(p, 'Hide Scope Ripple').scrollIntoViewIfNeeded()
  await btn(p, 'Fit to view').click()
  await expect(p.locator('.map .Inactive')).toHaveCount(0)
  await shot(p, 'known-impact')
  await expect(p.getByLabel('Catalogue, Confirmed')).toBeVisible()
  await btn(p, 'Brief').click()
  await expect(p.getByText(/Preferred proposal · Client writes/)).toBeVisible()
  await btn(p, 'Edit Content').click()
  await p.getByLabel('Scope wording').fill('Illustration ownership')
  await btn(p, 'Save').click()
  await expect(p.getByText('Preferred interpretations')).toHaveCount(0)
  await p.locator('.line', { hasText: 'Illustration ownership' }).click()
  await expect(p.locator('.choice', { hasText: 'Potentially outdated' })).toHaveCount(1)
  await expect(btn(p, 'Explore interpretations')).toBeEnabled()
  expect(actions).toEqual(['other', 'select'])
})

test('in-flight suppression and failed exploration leave existing tree intact', async ({
  page: p,
}) => {
  await p.goto('/')
  await btn(p, 'Willow Bakery').click()
  await p.getByLabel('Content, Unclear').click()
  const original = await p.locator('.map .label').allTextContents()
  let release: () => void
  const pending = new Promise<void>((done) => (release = done))
  let requests = 0
  await p.route('**/scope/interpretations', async (route) => {
    requests++
    await pending
    await route.fulfill({ status: 429, json: { detail: 'Provider limit reached.' } })
  })
  const explore = btn(p, 'Explore interpretations')
  await explore.click()
  await expect(explore).toBeDisabled()
  release!()
  await expect(p.getByRole('alert')).toHaveText('Provider limit reached.')
  await expect(explore).toBeEnabled()
  expect(await p.locator('.map .label').allTextContents()).toEqual(original)
  expect(requests).toBe(1)
})
