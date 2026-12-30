import type { Workspace, TreeNode } from './domain.generated'
import { indexTree } from './layout'

export type Row = { node: TreeNode; text: string }
export type Section = { heading: string; rows: Row[]; pending?: boolean }
const line = (s: string) => s.replace(/\s+/gu, ' ').trim()
const numbered = (items: string[]) => items.map((t, i) => `${i + 1}. ${line(t)}`).join('\n')

export function reviewItems(view: Workspace) {
  const open = new Set(view.decisions.flatMap((d) => d.requirement_ids))
  return view.nodes.filter(
    (n) =>
      n.available &&
      n.requirement &&
      n.requirement.classification !== 'Confirmed' &&
      !open.has(n.id),
  )
}

export function confirmedItems(view: Workspace) {
  return view.nodes.filter(
    (n) =>
      n.available &&
      n.requirement?.classification === 'Confirmed' &&
      n.requirement.lifecycle === 'Active',
  )
}

export function brief(view: Workspace) {
  const index = indexTree(view)
  const confirmed = confirmedItems(view)
  const grouped = new Map<string, Row[]>()
  const categories: Record<string, string> = {
    deliverable: 'Confirmed deliverables',
    feature: 'Capabilities',
    constraint: 'Constraints',
    deadline: 'Confirmed deadlines',
    responsibility: 'Responsibilities',
    exclusion: 'Explicit exclusions',
  }
  for (const node of confirmed) {
    const r = node.requirement!
    let heading = Object.hasOwn(categories, r.category)
      ? categories[r.category]
      : 'Other confirmed scope'
    let text = line(r.claim)
    if (r.category === 'deliverable')
      text = text.replace(
        /^add (?:an? )?([a-z ]+ (?:form|page|dashboard|portal)) instead[.]?$/i,
        '$1',
      )
    if (r.category === 'responsibility') {
      text = text.replace(/^(we|i)['’]ll /i, 'Client will ')
      if (/^(?:the )?freelancer will /i.test(text)) heading = 'Freelancer responsibilities'
      else if (/^(?:we|i|(?:the )?client) will /i.test(text)) {
        heading = 'Client responsibilities'
        text = text.replace(/^(we|i) will /i, 'Client will ')
      } else if (
        r.evidence.some((e) =>
          /^(we’ll|we'll|we will|i'll|i’ll|i will) (supply|provide) /i.test(e.quote),
        ) &&
        r.evidence.some((e) => e.quote.toLowerCase().includes(text.toLowerCase()))
      )
        heading = 'Client responsibilities'
    }
    const rows = grouped.get(heading) ?? []
    rows.push({ node, text })
    grouped.set(heading, rows)
  }
  const sections: Section[] = []
  for (const heading of [
    ...Object.values(categories),
    'Client responsibilities',
    'Freelancer responsibilities',
    'Other confirmed scope',
  ]) {
    const rows = grouped.get(heading)
    if (rows) sections.push({ heading, rows })
  }
  const decisions = view.decisions.map((d) => {
    const node = index.get(d.requirement_ids[0])!
    const repeated = view.decisions.some(
      (other) => other !== d && other.requirement_ids[0] === node.id,
    )
    return { node, text: line(repeated ? d.text : node.requirement!.claim) }
  })
  const review = reviewItems(view).map((node) => ({ node, text: line(node.requirement!.claim) }))
  if (decisions.length) sections.push({ heading: 'Open decisions', rows: decisions, pending: true })
  if (review.length) sections.push({ heading: 'Needs review', rows: review, pending: true })
  const affected = view.nodes
    .filter((n) => n.requirement?.reconsider && n.available)
    .map((node) => ({ node, text: line(node.label) }))
  if (affected.length)
    sections.push({ heading: 'Reconsider after scope changes', rows: affected, pending: true })
  const preferences = view.nodes
    .filter((n) => n.available && n.option?.preferred && !n.outdated)
    .map((node) => ({
      node: index.get(node.parent_id!)!,
      text:
        'Preferred proposal · ' +
        line(node.label) +
        ' (' +
        line(index.get(node.parent_id!)!.label) +
        ')',
    }))
  if (preferences.length)
    sections.push({ heading: 'Preferred interpretations', rows: preferences, pending: true })
  const checklist = (grouped.get('Confirmed deliverables') ?? [])
    .map((r) => '- [ ] ' + r.text)
    .join('\n')
  const questions = numbered(view.questions.map((q) => q.text))
  const total = (grouped.get('Confirmed deliverables') ?? []).length
  const capabilities = (grouped.get('Capabilities') ?? []).length
  const summary = [
    total && total + ' confirmed deliverable' + (total === 1 ? '' : 's'),
    capabilities &&
      capabilities + ' confirmed ' + (capabilities === 1 ? 'capability' : 'capabilities'),
    review.length && review.length + ' awaiting review',
    decisions.length && decisions.length + ' open decision' + (decisions.length === 1 ? '' : 's'),
  ]
    .filter(Boolean)
    .join(' · ')
  const focus = confirmed
    .filter((n) => ['deliverable', 'feature'].includes(n.requirement!.category))
    .slice(0, 3)
    .map((n) => {
      const choice = n.child_ids
        .map((id) => index.get(id)!)
        .filter((x) => x.option?.lifecycle === 'Active')
      return choice.length
        ? choice.map((x) => line(x.label)).join(' and ')
        : line(n.requirement!.claim)
            .replace(/^(we choose |we select |please )/i, '')
            .replace(/\.$/, '')
    })
  const description = focus.length
    ? focus.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' · ')
    : ''
  const overview = [
    line(view.project.title),
    description,
    summary,
    view.partial ? 'Partial analysis · Review the full request' : '',
  ]
    .filter(Boolean)
    .join('\n')
  const document = [
    overview,
    ...sections.map((s) =>
      [
        s.heading,
        ...s.rows.map(
          ({ node, text }) =>
            '- ' +
            (s.pending ? 'To be confirmed · ' : '') +
            (node.requirement?.origin === 'Freelancer'
              ? 'Proposed ' + node.requirement.category + ' · '
              : '') +
            text,
        ),
      ].join('\n'),
    ),
    questions && 'Clarification questions\n' + questions,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { sections, description, summary, document, checklist, questions, message: view.message }
}
