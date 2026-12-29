import { expect, test } from 'vitest'
import original from '../../shared/synthetic-project.json'
import generated from '../../shared/synthetic-workspace.json'
import type { Ripple, Workspace } from './domain.generated'

// Pytest checks the fixture against the actual Python projection.
const view = generated.workspace as Workspace
const impact = generated.ripple as Ripple

test('tree and brief reference the same synthetic source revision', () => {
  expect(view.version).toBe(original.version)
  expect(view.root_id).toBe(original.project.id)
  const byId = new Map(view.nodes.map(node => [node.id, node]))
  expect(byId.get(view.root_id)?.parent_id).toBeNull()
  for (const node of view.nodes) {
    for (const child of node.child_ids) expect(byId.get(child)?.parent_id).toBe(node.id)
  }
  expect(view.deliverables[0]).toEqual(byId.get('site')?.requirement)
  expect(view.next_question).toEqual(view.questions[0])
  expect(view.message).toContain(view.questions[0].text)
})

test('logical impact retains its cause across serialization', () => {
  const date = impact.direct.find(effect => effect.id === 'date')
  expect(date?.certainty).toBe('Dependency')
  expect(date?.via[0].source).toBe(impact.changed_id)
  expect(date?.via[0].relation).toBe('Prerequisite')
})
