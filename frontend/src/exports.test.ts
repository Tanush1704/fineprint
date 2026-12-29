import { expect, test } from 'vitest'
import sample from '../../shared/synthetic-workspace.json'
import project from '../../shared/synthetic-project.json'
import type { ProjectState, Workspace } from './domain.generated'
import { exportBrief } from './exports'

const view = sample.workspace as Workspace
const state = project as ProjectState
test('brief export separates pending scope, sources and exclusions', () => {
  const id = view.deliverables[0].id
  const nodes = view.nodes.map((n) =>
    n.id === id
      ? {
          ...n,
          requirement: { ...n.requirement!, category: 'exclusion', claim: 'Hosting excluded' },
        }
      : n,
  )
  const output = exportBrief({ ...view, nodes }, state, true, false)
  expect(output.text).toContain('Explicit exclusions')
  expect(output.text).toContain('Hosting excluded')
  expect(output.text).toContain('To be confirmed')
  expect(output.text).toContain('Historical revision')
  expect(output.checklist).not.toContain('Hosting')
  expect(output.text).not.toContain('“')
  expect(exportBrief(view, state, false, true).text).toContain('“')
})
test('inactive work is absent and markup in multilingual titles remains text', () => {
  const id = view.deliverables[0].id
  const nodes = view.nodes.map((n) =>
    n.id === id
      ? { ...n, available: false, requirement: { ...n.requirement!, claim: 'HiddenScope' } }
      : n,
  )
  const out = exportBrief(
    { ...view, nodes, project: { ...view.project, title: 'हैलो 東京 <img src=x>' } },
    state,
    false,
    false,
  )
  expect(out.markdown).toContain('हैलो 東京')
  expect(out.markdown).not.toContain('<img')
  expect(out.markdown).not.toContain('HiddenScope')
})
