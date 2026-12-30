import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const b = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const saved = async (p: Page) => expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
const menu = async (p: Page) => p.locator('.exportmenu summary').click()
const shot = async (p: Page, name: string) =>
  p.screenshot({ path: 'test-results/cp09/' + name + '.png', fullPage: true })
async function download(p: Page, label: string) {
  const wait = p.waitForEvent('download')
  await b(p, label).click()
  return readFile(await (await wait).path(), 'utf8')
}
const backup = async (p: Page) => JSON.parse(await download(p, 'Download project backup (.json)'))
const upload = async (p: Page, data: string) =>
  p
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(data) })
async function start(p: Page) {
  await p.goto('/')
  await b(p, 'Willow Bakery').click()
  await saved(p)
}
async function projects(p: Page) {
  await b(p, 'Projects').click()
  await expect(p.locator('.library')).toBeVisible()
}

test('live synthetic CP09 recovery and portability', async ({ page: p }) => {
  test.skip(process.env.LIVE_09 !== '1')
  test.setTimeout(85000)
  const calls: string[] = []
  p.on('request', (r) => {
    if (
      r.url().includes('/analyse/') ||
      (r.url().includes('/scope/') && !r.url().endsWith('/scope/open'))
    )
      calls.push(r.url().split('/').at(-1)!)
  })
  async function submit(name: string, url: string) {
    const wait = p.waitForResponse('**/' + url)
    const start = Date.now()
    await b(p, name).click()
    const r = await wait
    const data = await r.json()
    console.log(
      name,
      r.status(),
      Date.now() - start,
      data.usage ?? data.extraction?.usage,
      data.verification,
      data.detail,
    )
    expect(r.ok()).toBeTruthy()

    await saved(p)
    return data
  }
  let result
  if (process.env.RECOVERY_FIXTURE) {
    const state = JSON.parse(await readFile(process.env.RECOVERY_FIXTURE, 'utf8')).state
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
        alternatives: false,
        branches: [],
        fold: null,
        selected: null,
        reply: '',
        questionVersion: 0,
      },
    }
    await p.goto('/#projects')
    await upload(p, JSON.stringify(data))
    await saved(p)
    await p
      .getByLabel(/Ordering.*Unclear/i)
      .first()
      .click()
    if (state.version === 1) {
      await p.locator('.other summary').click()
      await p.getByLabel('Other interpretation').fill('Telephone orders')
      result = await submit('Add proposal', 'scope/interpretations')
    } else {
      await expect(b(p, 'Explore interpretations')).toHaveCount(0)
      await b(p, 'Reveal branches').click()
      result = { state }
    }
  } else {
    await p.goto('/')
    await p.getByLabel('Project name').fill('Florist · Synthetic')
    await p
      .getByLabel('Client request')
      .fill(
        "We need a modern website for our shop where customers can browse flowers and view prices. We're not sure about ordering methods yet.",
      )
    await submit('Analyse request', 'analyse/verified')
    await p
      .getByLabel(/Ordering.*Unclear/i)
      .first()
      .click()
    result = await submit('Explore interpretations', 'scope/interpretations')
  }
  const choice = result.state.revisions.at(-1).snapshot.alternatives[0].label
  await p.getByLabel('Client reply').fill('We choose ' + choice + '.')
  const pending = await submit('Review reply', 'scope/reply')
  expect(pending.usage).toBeNull()
  const accepted = await submit('Approve', 'scope/reply')
  expect(accepted.state.revisions.at(-1).redlines[0].outcome).toBe('Accepted')
  const count = calls.length
  await p.reload()
  await saved(p)
  await expect(p.locator('.map .Selected')).toHaveCount(1)
  await expect(p.locator('.redline')).toContainText('Selection · Accepted')
  await shot(p, 'recovered')
  await projects(p)
  await b(p, '＋ New project').click()
  await b(p, 'Willow Bakery').click()
  await saved(p)
  await projects(p)
  await expect(p.locator('.projectrow')).toHaveCount(2)
  await shot(p, 'projects')
  await p.locator('.openproject').filter({ hasText: 'Florist' }).click()
  await saved(p)
  await menu(p)
  await shot(p, 'menu')
  const md = await download(p, 'Download Markdown')
  expect(md).toContain('To be confirmed')
  expect(md).toContain(choice)
  const json = await backup(p)
  expect(json.state).toEqual(accepted.state)
  expect(JSON.stringify(json)).not.toMatch(/api_key|gsk_|Bearer |"workspace"/i)
  await p.pdf({ path: 'test-results/cp09/brief.pdf', preferCSSPageSize: true })
  await p.emulateMedia({ media: 'print' })
  await p.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await expect(p.locator('.printbrief')).toContainText(choice)
  await shot(p, 'print')
  await p.emulateMedia({ media: 'screen' })
  await p.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await menu(p)
  await projects(p)
  p.once('dialog', (d) => d.accept())
  await upload(p, JSON.stringify(json))
  await saved(p)
  await expect(p.locator('header')).toContainText('(imported)')
  await shot(p, 'imported')
  await menu(p)
  const copy = await backup(p)
  expect(copy.state.project.id).not.toBe(json.state.project.id)
  expect(copy.state.revisions).toEqual(json.state.revisions)
  expect(calls.length).toBe(count)
})

test('real IndexedDB draft, pending Redline, options, history, print and backup', async ({
  page: p,
}) => {
  await start(p)
  await p.getByText('Show alternatives').click()
  await p.getByLabel('Client reply').fill('We choose WhatsApp ordering.')
  await b(p, 'Review reply').click()
  await expect(p.locator('.redline')).toContainText('Selection · Pending')
  const field = p.getByLabel('Client reply')
  await field.fill('1. Café दिल्ली 你好')
  await p.getByLabel('Original question version').selectOption('1')
  await saved(p)
  await p.reload()
  await expect(field).toHaveValue('1. Café दिल्ली 你好')
  await expect(p.getByLabel('Original question version')).toHaveValue('1')
  await expect(p.locator('.map .Inactive')).toHaveCount(2)
  await b(p, 'Approve').click()
  await expect(p.locator('.redline')).toContainText('Accepted')
  await saved(p)
  await p.reload()
  await p.locator('.versions summary').click()
  await p
    .locator('.versions button')
    .filter({ hasText: 'v1 ·' })
    .click()
  await expect(p.locator('.historic')).toBeVisible()
  await menu(p)
  const md = await download(p, 'Download Markdown')
  expect(md).toContain('Historical revision 1')
  expect(md).not.toContain('“product catalogue”')
  await p.getByLabel('Include original quotations').check()
  expect(await download(p, 'Download Markdown')).toContain('“product catalogue”')
  const json = await backup(p)
  expect(json.state.version).toBe(3)
  await p.pdf({ path: 'test-results/cp09/demo.pdf', preferCSSPageSize: true })
  await menu(p)
  await projects(p)
  p.once('dialog', (d) => d.accept())
  await upload(p, JSON.stringify(json))
  await saved(p)
  await menu(p)
  expect((await backup(p)).state.revisions).toEqual(json.state.revisions)
})

test('library actions, Unicode and deletion isolation', async ({ page: p }) => {
  await start(p)
  await projects(p)
  await p.getByLabel('Project actions').first().click()
  await b(p, 'Duplicate').click()
  const rows = p.locator('.projectrow')
  await expect(rows).toHaveCount(2)
  p.once('dialog', (d) => d.accept('Café 東京'))
  await p.getByLabel('Project actions').first().click()
  await rows.first().getByText('Rename').click()
  await expect(rows.first()).toContainText('Café 東京')
  await p.getByLabel('Search projects').fill('café')
  await expect(rows).toHaveCount(1)
  await p.locator('.openproject').click()
  await menu(p)
  expect(await download(p, 'Download Markdown')).toContain('Café 東京')
  await menu(p)
  await projects(p)
  p.once('dialog', (d) => d.dismiss())
  await p.getByLabel('Project actions').first().click()
  await rows.first().getByText('Delete').click()
  await expect(rows).toHaveCount(2)
  p.once('dialog', (d) => d.accept())
  await rows.first().getByText('Delete').click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Willow')
  p.once('dialog', (d) => d.accept())
  await b(p, 'Clear all local projects').click()
  await expect(rows).toHaveCount(0)
  await p.reload()
  await expect(p.getByText(/Create your first project/)).toBeVisible()
})

test('two tabs cannot overwrite or resurrect projects', async ({ page: p, context }) => {
  await start(p)
  const other = await context.newPage()
  await other.goto(p.url())
  await saved(other)
  await p.getByLabel('Client reply').fill('First tab')
  await saved(p)
  await expect(other.getByRole('alert')).toContainText('another tab')
  await other.getByLabel('Client reply').fill('Second tab')
  await expect(other.getByRole('alert')).toContainText('another tab')
  await p.reload()
  await expect(p.getByLabel('Client reply')).toHaveValue('First tab')
  await projects(p)
  p.once('dialog', (d) => d.accept())
  await p.getByLabel('Project actions').first().click()
  await b(p, 'Delete').click()
  await expect(p.locator('.projectrow')).toHaveCount(0)
  await other.getByLabel('Client reply').fill('Old tab')
  await expect(other.getByRole('alert')).toContainText('another tab')
  await p.reload()
  await expect(p.getByText(/Create your first project/)).toBeVisible()
})

test('malformed, incompatible and oversized backups rejected', async ({ page: p }) => {
  await p.goto('/')
  await projects(p)
  for (const bad of ['{', '{"format":"fineprint-project","version":2}', 'x'.repeat(4194305)]) {
    await upload(p, bad)
    await expect(p.getByRole('alert')).toBeVisible()
    await expect(p.locator('.projectrow')).toHaveCount(0)
  }
})
test('denied database still allows an in-memory workspace and backup', async ({ page: p }) => {
  await p.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }))
  await p.goto('/')
  await b(p, 'Willow Bakery').click()
  await expect(p.getByRole('alert')).toContainText('unavailable')
  await menu(p)
  expect((await backup(p)).state.version).toBe(1)
})
for (const mode of ['abort', 'quota']) {
  test('last committed state survives ' + mode, async ({ page: p }) => {
    await start(p)
    await p.evaluate((mode) => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (mode === 'quota') throw new DOMException('Storage full', 'QuotaExceededError')
        const req = put.apply(this, args)
        this.transaction.abort()
        return req
      }
    }, mode)
    await p.getByLabel('Client reply').fill('Interrupted')
    await expect(p.getByRole('alert')).toContainText('unavailable')
    await p.reload()
    await saved(p)
    await expect(p.getByLabel('Client reply')).toHaveValue('')
  })
}

test('synthetic creation generates a title and recovers folds, evidence and all clipboard exports', async ({
  page: p,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const sample = await (await p.request.get('/synthetic-mixed.json')).json()
  let requests = 0
  await p.route('**/analyse/verified', (r) => {
    requests++
    return r.fulfill({ json: sample })
  })
  await p.goto('/')
  await p.getByLabel('Client request').fill(sample.state.revisions[0].snapshot.sources[0].text)
  await b(p, 'Analyse request').click()
  await saved(p)
  await expect(p.locator('header .project')).toHaveText('Willow Bakery')
  await p.getByLabel('Collapse Online ordering').click()
  await p.getByLabel('Catalogue, Confirmed').click()
  await saved(p)
  await p.reload()
  await saved(p)
  await expect(p.getByLabel('Expand Online ordering')).toBeVisible()
  await expect(p.locator('blockquote')).toHaveText('product catalogue')
  await menu(p)
  for (const [label, fragment] of [
    ['Copy complete brief', 'To be confirmed'],
    ['Copy deliverables checklist', 'Catalogue'],
    ['Copy clarification message', 'Could you clarify'],
    ['Copy scope-change summary', 'Revision 1'],
  ]) {
    await b(p, label).click()
    await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toContain(fragment)
  }
  const json = await backup(p)
  expect(Object.keys(json).sort()).toEqual(['demo', 'format', 'preferences', 'state', 'version'])
  expect(JSON.stringify(json)).not.toMatch(/api_key|gsk_|Bearer |"workspace"/i)
  expect(json.state.revisions).toEqual(sample.state.revisions)
  expect(requests).toBe(1)
})

test('cold Chrome restart recovers the saved synthetic project', async ({
  playwright,
  baseURL,
}, info) => {
  const profile = info.outputPath('isolated-synthetic-profile')
  const launch = () =>
    playwright.chromium.launchPersistentContext(profile, { channel: 'chrome', baseURL })
  const first = await launch()
  try {
    const p = await first.newPage()
    await start(p)
    await p.getByLabel('Client reply').fill('Synthetic draft across restarts')
    await saved(p)
  } finally {
    await first.close()
  }
  const second = await launch()
  try {
    const p = await second.newPage()
    await p.goto('/#projects')
    await p.locator('.openproject').click()
    await expect(p.getByLabel('Client reply')).toHaveValue('Synthetic draft across restarts')
    await saved(p)
  } finally {
    await second.close()
  }
})

test('imported markup remains text in the workspace and Markdown', async ({ page: p }) => {
  await start(p)
  await menu(p)
  const file = await backup(p)
  file.state.project.id = 'synthetic-markup'
  file.state.project.title = '<img src=x onerror="document.title=123">'
  await projects(p)
  await upload(p, JSON.stringify(file))
  await saved(p)
  await expect(p.getByText(file.state.project.title, { exact: true }).first()).toBeVisible()
  await expect(p.locator('img[src=x]')).toHaveCount(0)
  await menu(p)
  const markdown = await download(p, 'Download Markdown')
  expect(markdown).toContain('&lt;img')
  expect(markdown).not.toContain('<img')
})

test('brand title works without a confirmed output and a rename survives reopening', async ({
  page: p,
}) => {
  const sample = await (await p.request.get('/synthetic-mixed.json')).json()
  const source = sample.state.revisions[0].snapshot.sources[0]
  source.text += ' Our project is called Pine Studio.'
  sample.workspace.deliverables = []
  let calls = 0
  await p.route('**/analyse/verified', (r) => {
    calls++
    return r.fulfill({ json: sample })
  })
  await p.goto('/')
  await p.getByLabel('Client request').fill(source.text)
  await b(p, 'Analyse request').click()
  await saved(p)
  await expect(p.locator('header .project')).toHaveText('Pine Studio')
  await expect(p.locator('.root-label')).toHaveText('Pine Studio')
  await b(p, 'Document').click()
  await expect(p.locator('h1:visible').filter({ hasText: 'Pine Studio' }).first()).toBeVisible()
  await menu(p)
  expect(await download(p, 'Download Markdown')).toContain('# Pine Studio')
  expect((await backup(p)).state.project.title).toBe('Pine Studio')
  await menu(p)
  await projects(p)
  await expect(p.locator('.projectrow')).toContainText('Pine Studio')
  p.once('dialog', (d) => d.accept('Pine launch'))
  await p.getByLabel('Project actions').first().click()
  await p.getByText('Rename', { exact: true }).click()
  await expect(p.locator('.projectrow')).toContainText('Pine launch')
  await p.locator('.openproject').click()
  await expect(p.locator('header .project')).toHaveText('Pine launch')
  await p.reload()
  await saved(p)
  await expect(p.locator('header .project')).toHaveText('Pine launch')
  expect(calls).toBe(1)
})
