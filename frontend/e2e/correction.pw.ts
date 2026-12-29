import { test, expect } from '@playwright/test'

// The real request stays out of the repository. Supply it privately at runtime.
const cases = [
  [
    'client',
    process.env.REVIEW_REQUEST,
    'Website',
    'Browse cakes',
    'Order online',
    'Client supplies product photos',
    'Modern design',
    'Easy to use',
    'Launch deadline',
    'Online payments',
  ],
  [
    'school',
    "Hello! We need a clean portal for our school where students can browse courses and download materials. We'd like it to be intuitive and ready soon. We'll supply the course descriptions. We're unsure about certificates yet.",
    'Portal',
    'Browse courses',
    'Download materials',
    'Client supplies course descriptions',
    'Clean design',
    'Intuitive',
    'Launch deadline',
    'Certificates',
  ],
  [
    'clinic',
    'Create a simple app for our clinic where patients can view schedules and book appointments. It should be easy to use and ready quickly. We will provide the staff photos. We are not sure about reminders yet.',
    'App',
    'View schedules',
    'Book appointments',
    'Client supplies staff photos',
    'Simple design',
    'Easy to use',
    'Launch deadline',
    'Reminders',
  ],
] as const
for (const [name, request, ...labels] of cases) {
  test('live correction ' + name, async ({ page }) => {
    test.skip(process.env.CORRECTION_CASE !== name)
    test.setTimeout(65000)
    if (!request) throw Error('Set REVIEW_REQUEST privately')
    await page.goto('/')
    await page
      .getByLabel('Project name')
      .fill({ client: 'Bakery website', school: 'Learning portal', clinic: 'Clinic app' }[name])
    await page.getByLabel('Client request').fill(request)
    const pending = page.waitForResponse('**/analyse/verified', { timeout: 56000 })
    const start = Date.now()
    await page.getByText('Build scope tree').click()
    const response = await pending
    const data = await response.json()
    console.log(
      name,
      response.status(),
      Date.now() - start,
      data.extraction?.usage,
      data.verification,
      data.detail,
    )
    expect(response.status()).toBe(200)
    const w = data.workspace
    console.log(
      w.nodes.map((n) => [n.label, n.requirement?.classification]),
      w.open_decisions,
    )
    const dest =
      name === 'client' ? '/private/tmp/fineprint-cp06-client' : 'test-results/screenshots/regression-' + name
    await expect(page.locator('.map')).toBeVisible()
    await page.mouse.move(1, 1)
    await page.screenshot({ path: dest + '.png' })
    expect(data.partial).toBe(false)
    expect(w.open_decisions).toBe(4)
    await expect(page.locator('.decisions .line')).toHaveCount(4)
    await expect(page.locator('.count')).toHaveText('4 decisions open')
    const reqs = data.state.revisions[0].snapshot.requirements
    expect(reqs).toHaveLength(8)
    for (const [i, label] of labels.entries()) {
      const node = w.nodes.find((n) => n.label === label)
      const req = reqs.find((r) => r.id === node?.id)
      expect(req?.classification, label).toBe(i < 4 ? 'Confirmed' : 'Unclear')
      expect(node.requirement).toEqual(req)
      expect(req.evidence).toHaveLength(1)
      const e = req.evidence[0]
      expect(Array.from(request).slice(e.start, e.end).join('')).toBe(e.quote)
      await expect(page.getByLabel(label + ', ' + req.classification)).toBeVisible()
    }
    const clipped = await page.locator('.map').evaluate((map) => {
      const b = map.getBoundingClientRect()
      const boxes = Array.from(map.querySelectorAll('.label')).map((l) => l.getBoundingClientRect())
      return boxes.some(
        (r, i) =>
          r.left < b.left ||
          r.right > b.right ||
          r.top < b.top ||
          r.bottom > b.bottom ||
          boxes
            .slice(i + 1)
            .some(
              (s) => s.left < r.right && s.right > r.left && s.top < r.bottom && s.bottom > r.top,
            ),
      )
    })
    expect(clipped).toBe(false)
    await page.getByLabel(labels[2] + ', Confirmed').click()
    await page.mouse.move(1, 1)
    await expect(page.locator('blockquote')).toHaveText(
      reqs.find((r) => r.id === w.nodes.find((n) => n.label === labels[2]).id).evidence[0].quote,
    )
    await page.screenshot({ path: dest + '-evidence.png' })
  })
}
