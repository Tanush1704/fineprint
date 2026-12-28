import { expect, test } from 'vitest'
import fixture from '../../shared/synthetic-project.json'
import spans from '../../shared/synthetic-spans.json'
import type { ProjectState } from './domain.generated'
import { immutableSource, matchesEvidence } from './evidence'

// This exact fixture is parsed by Pydantic in the contract suite. No untrusted input.
const state = fixture as ProjectState
const snapshot = state.revisions[0].snapshot
const sources = snapshot.sources.map(immutableSource)

test.each(spans)('synthetic span $ref matches $valid', ({ ref, valid }) => {
  expect(matchesEvidence(ref, sources)).toBe(valid)
})

test('versioned synthetic state round trips with all exact evidence', () => {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state)
  expect(state.version).toBe(state.revisions.length)
  expect(state.schema_version).toBe('1')
  for (const item of snapshot.requirements) {
    for (const ref of item.evidence) expect(matchesEvidence(ref, sources)).toBe(true)
  }
  expect(Reflect.set(sources[0], 'text', 'replacement')).toBe(false)
  expect(snapshot.requirements.map(item => item.classification))
    .toEqual(['Confirmed', 'Unclear', 'Missing', 'Conflict'])
  expect(snapshot.alternatives.every(item => item.lifecycle === 'Proposed')).toBe(true)
})
