import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const shot = async (p: Page, name: string) => {
  await p.mouse.move(2, 2)
  await p
    .locator('.map')
    .evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))),
    )
  await p.screenshot({ path: 'test-results/cp08/' + name + '.png' })
}
test('live synthetic Redline conversation', async ({ page: p }) => {
  test.skip(process.env.LIVE_REDLINE !== '1')
  test.setTimeout(90000)
  async function send(url: string, name: string) {
    const start = Date.now()
    const wait = p.waitForResponse('**/' + url)
    await button(p, name).click()
    const resp = await wait
    const result = await resp.json()
    console.log(
      name,
      resp.status(),
      Date.now() - start,
      result.usage ?? result.extraction?.usage,
      result.verification,
      result.detail,
      result.state?.revisions.at(-1).redlines?.map((l: any) => [l.kind, l.outcome, l.verification]),
      result.workspace?.nodes.map((n: any) => n.label),
    )
    expect(resp.ok()).toBeTruthy()

    return result
  }
  await p.goto('/')
  await p.getByLabel('Project name').fill('Florist · Synthetic')
  await p
    .getByLabel('Client request')
    .fill(
      "We need a modern website for our shop where customers can browse flowers and view prices. We're not sure about ordering methods yet.",
    )
  const initial = await send('analyse/verified', 'Analyse request')
  await p
    .getByLabel(/Ordering.*Unclear/i)
    .first()
    .click()
  await shot(p, 'original')
  const split = await send('scope/interpretations', 'Explore interpretations')
  const option = split.state.revisions.at(-1).snapshot.alternatives[0]
  const composer = p.getByLabel('Client reply')
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(p, 'Copy all').click()
  expect(await p.evaluate(() => navigator.clipboard.readText())).toContain('1.')
  const choice = 'We choose ' + option.label + ' for ordering.'
  await composer.fill(choice)
  await shot(p, 'pasted')
  await send('scope/reply', 'Review reply')
  async function accept() {
    if (await button(p, 'Approve').count()) await send('scope/reply', 'Approve')
  }
  await expect(p.locator('.redline')).toContainText('Selection')
  await accept()
  await expect(p.locator('.map .Selected')).toHaveCount(1)
  await expect(p.locator('.count')).toContainText(String(initial.workspace.open_decisions - 1))
  for (const a of split.state.revisions.at(-1).snapshot.alternatives)
    await expect(p.locator('.map').getByText(a.label, { exact: true })).toBeVisible()
  await shot(p, 'updated')
  await button(p, 'Brief').click()
  await expect(p.locator('aside')).toContainText(choice)
  await shot(p, 'brief')
  const previous = Number(
    (await p.getByRole('button', { name: /Redline · v/ }).innerText()).split('v')[1],
  )
  await composer.fill('Please change the website to a five-page website.')
  await send('scope/reply', 'Review reply')
  await expect(p.locator('.redline')).toContainText('Amendment · Pending')
  await shot(p, 'review')
  await p.locator('.redline summary', { hasText: 'Scope Ripple' }).first().click()
  await shot(p, 'ripple')
  await accept()
  await button(p, 'Brief').click()
  await expect(p.locator('aside')).toContainText('five-page website')
  await shot(p, 'amended')
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  await p.reload()
  await expect(p.locator('aside')).toContainText('five-page website')
  await p.locator('.exportmenu summary').click()
  const download = p.waitForEvent('download')
  await button(p, 'Download Markdown').click()
  expect(await readFile(await (await download).path(), 'utf8')).toContain('five\\-page website')
  await p.keyboard.press('Escape')
  await expect(p.locator('.exportmenu nav')).toBeHidden()
  await p.getByRole('button', { name: /Redline · v/ }).click()
  await p.locator('.versions summary').click()
  await p
    .locator('.versions button')
    .filter({ hasText: 'v' + String(previous) + ' ·' })
    .click()
  await expect(p.locator('.historic')).toBeVisible()
  await expect(p.locator('.redline')).toContainText(choice)
  await shot(p, 'history')
  await button(p, 'Restore v' + previous + ' as new')
    .first()
    .click()
  await expect(p.locator('.historic')).toHaveCount(0)
  await expect(p.locator('.redline')).toContainText('Restored v')
  await shot(p, 'restored')
  await composer.fill('Maybe add online payments if our budget allows.')
  const ambiguous = await send('scope/reply', 'Review reply')
  await expect(p.locator('.redline')).toContainText('Held')
  expect(ambiguous.state.revisions.at(-1).snapshot.requirements).toEqual(
    ambiguous.state.revisions.at(-2).snapshot.requirements,
  )
  await shot(p, 'held')
})
test('Redline keeps a failed draft and requires a numbered question version', async ({
  page: p,
}) => {
  await p.goto('/')
  await button(p, 'Willow Bakery').click()
  const field = p.getByLabel('Client reply')
  await field.fill('1. We will provide photos.')
  await button(p, 'Review reply').click()
  await expect(p.getByRole('alert')).toContainText('original question version')
  await field.fill('Please remove the catalogue.')
  await p.route('**/scope/reply', async (r) => {
    await r.fulfill({ status: 503, json: { detail: 'Provider unavailable' } })
  })
  await button(p, 'Review reply').click()
  await expect(p.getByRole('alert')).toContainText('Provider unavailable')
  await expect(field).toHaveValue('Please remove the catalogue.')
})

test('synthetic inactive ordering route and known Ripple without a provider', async ({
  page: p,
}) => {
  await p.goto('/')
  await button(p, 'Willow Bakery').click()
  await p.getByLabel('Client reply').fill('We choose WhatsApp ordering.')
  await button(p, 'Review reply').click()
  await expect(p.locator('.redline')).toContainText('Direct · Cart & checkout')
  await expect(p.locator('.redline')).toContainText('Potential · Payment method')
  await p.locator('.redline summary', { hasText: 'Scope Ripple' }).scrollIntoViewIfNeeded()
  await shot(p, 'known-impact')
  await p.route(
    '**/scope/reply',
    (r) => r.fulfill({ status: 409, json: { detail: 'Stale revision' } }),
    { times: 1 },
  )
  await button(p, 'Approve').click()
  await expect(p.getByRole('alert')).toContainText('Stale revision')
  await expect(p.locator('.redline')).toContainText('Selection · Pending')
  await button(p, 'Approve').click()
  await expect(p.locator('.redline')).toContainText('Selection · Accepted')
  await button(p, 'Brief').click()
  await expect(p.locator('aside')).toContainText('Reconsider after scope changes')
  await p.getByRole('button', { name: /Redline · v/ }).click()
  await p.locator('.versions summary').click()
  await p
    .locator('.versions button')
    .filter({ hasText: 'v1 ·' })
    .click()
  await expect(p.locator('.historic')).toBeVisible()
  await button(p, 'Brief').click()
  await expect(button(p, '＋ Add item')).toBeDisabled()
  await button(p, 'Restore v1 as new').click()
  await expect(p.locator('.redline')).toContainText('Restored v1')
})
