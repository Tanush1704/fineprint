import { test, expect } from '@playwright/test'

test('question context survives reload, partial answers, completion and restore', async ({
  page: p,
}) => {
  const { state } = await (await p.request.get('/synthetic-mixed.json')).json()
  const snap = state.revisions[0].snapshot
  const words = ['Budget around ₹12,000', 'Modern design']
  snap.sources[0].text = words.join('. ')
  snap.requirements = words.map((quote, i) => {
    const start = snap.sources[0].text.indexOf(quote)
    return {
      ...snap.requirements[0],
      id: ['budget', 'style'][i],
      category: 'ambiguity',
      claim: quote,
      classification: 'Unclear',
      review: 'Pending',
      evidence: [{ source_id: 'request', quote, start, end: start + quote.length }],
    }
  })
  for (const k of ['groups', 'dependencies', 'alternatives', 'questions', 'changes']) snap[k] = []
  const data = {
    format: 'fineprint-project',
    version: 1,
    demo: false,
    state,
    preferences: {
      width: 30,
      panel: false,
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
  await p
    .locator('input[type=file]')
    .setInputFiles({
      name: 'brochure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  const prompt = p.locator('.next > span')
  const submit = async (text: string, rid: string, version: number) => {
    await p.getByLabel('Client reply').fill(text)
    const wait = p.waitForResponse('**/scope/reply')
    await b('Review reply').click()
    const response = await wait
    expect(response.ok()).toBeTruthy()
    const question = response.request().postDataJSON().question
    expect(question).toMatchObject({ id: 'ask:' + rid, requirement_id: rid, version })
    expect((await response.json()).state.revisions.at(-1).redlines[0]).toMatchObject({
      question_text: question.text,
      target: rid,
    })
  }
  await b('Next question').click()
  await expect(prompt).toContainText('design')
  await p.getByLabel('Client reply').fill('less text')
  await expect(p.getByText('Saved locally', { exact: true })).toBeVisible()
  await p.reload()
  await expect(prompt).toContainText('design')
  await submit('maybe', 'style', 1)
  await expect(prompt).toContainText('Please specify')
  await submit('less text', 'style', 2)
  await expect(prompt).toContainText('Answer saved')
  await submit('13500', 'budget', 3)
  await expect(prompt).toContainText('₹13,500')
  await submit('flexible', 'budget', 4)
  await expect(b('Review brief')).toBeVisible()
  await expect(p.getByLabel('Client reply')).toHaveCount(0)
  await b('New client reply').click()
  await expect(p.getByLabel('Client reply')).toBeVisible()
  await b('History').click()
  await p.locator('.versions button').filter({ hasText: 'v1 ·' }).click()
  await b('Restore v1 as new').click()
  await expect(p.locator('.redline')).toContainText('Restored v1')
  await expect(prompt).toContainText('₹12,000')
})
