import { expect, test } from 'vitest'
import fixture from '../../shared/synthetic-workspace.json'
import type { Workspace } from './domain.generated'
import { brief } from './brief'

const original = fixture.workspace as Workspace
function example(category: string, claim: string) {
  const deliverable = original.deliverables[0]
  return {
    ...original,
    nodes: original.nodes.map((n) =>
      n.id === deliverable.id ? { ...n, requirement: { ...deliverable, category, claim } } : n,
    ),
  }
}
test.each([
  ['exclusion', 'Hosting is excluded', 'Explicit exclusions'],
  ['constraint', 'Support Android', 'Constraints'],
  ['deadline', 'Launch 1 March', 'Confirmed deadlines'],
  ['responsibility', 'Freelancer will supply text', 'Freelancer responsibilities'],
  ['responsibility', 'We will provide photos', 'Client responsibilities'],
])('projects %s with its correct heading', (category, claim, heading) => {
  const output = brief(example(category, claim))
  expect(output.document).toContain(heading)
  expect(output.document).toContain(claim.replace('We will', 'Client will'))
  expect(output.checklist).not.toContain(claim)
})
test('inactive and conditional work is omitted from confirmed copy', () => {
  const source = example('deliverable', 'Hidden work')
  const id = original.deliverables[0].id
  const view = {
    ...source,
    nodes: source.nodes.map((n) => (n.id === id ? { ...n, available: false } : n)),
  }
  expect(brief(view).document).not.toContain('Hidden work')
  expect(brief(view).checklist).not.toContain('Hidden work')
})
test('unresolved and confirmed scope stay separate', () => {
  const copy = brief(original)
  expect(copy.document).toContain('To be confirmed')
  expect(copy.checklist).toBe(original.deliverables.map((r) => '- [ ] ' + r.claim).join('\n'))
  expect(copy.message).toBe(original.message)
  expect(copy.questions.split('\n')).toHaveLength(original.questions.length)
})

test('a preference stays pending and disappears from copy when stale', () => {
  const parent = original.nodes.find((n) => n.requirement?.classification === 'Unclear')!
  const label = 'Optional delivery channel'
  const option = {
    ...parent,
    id: 'channel',
    parent_id: parent.id,
    label,
    kind: 'Alternative',
    requirement: null,
    child_ids: [],
    option: {
      id: 'channel',
      group_id: 'channels',
      label,
      impact: 'Delivery method',
      origin: 'AI',
      lifecycle: 'Proposed',
      member_ids: [],
      preferred: true,
    },
  } as const
  const nodes = original.nodes.map((n) =>
    n === parent ? { ...n, child_ids: [...n.child_ids, option.id] } : n,
  )
  const display = (outdated: boolean) =>
    brief({ ...original, nodes: [...nodes, { ...option, outdated }] })
  expect(display(false).document).toContain('Preferred proposal · ' + label)
  expect(display(false).checklist).toEqual(brief(original).checklist)
  expect(display(true).document).toEqual(brief(original).document)
})

test('a reviewed replacement appears as the deliverable in the checklist', () => {
  const output = brief(example('deliverable', 'Add a visitor registration form instead.'))
  expect(output.checklist).toContain('visitor registration form')
  expect(output.checklist).not.toContain('instead')
})
test('first-person ownership in a client reply is attributed to the client', () => {
  const output = brief(example('responsibility', "I'll provide the artwork."))
  expect(output.document).toContain('Client responsibilities')
  expect(output.document).toContain('Client will provide the artwork.')
})
