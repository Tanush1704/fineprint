import type { Workspace, ProjectState } from './domain.generated'
import { brief } from './brief'

const line = (s: string) => s.replace(/\s+/gu, ' ').trim()
const escape = (s: string) =>
  line(s)
    .replace(/[\\`*_{}[\]()<>#+.!|~&-]/g, '\\$&')
    .replaceAll('\\<', '&lt;')
    .replaceAll('\\>', '&gt;')
export function exportBrief(
  view: Workspace,
  state: ProjectState,
  historical: boolean,
  quotes: boolean,
) {
  const output = brief(view)
  const question = (q: Workspace['questions'][number]) => {
    if (quotes || !/[“"]/.test(q.text)) return line(q.text)
    const subject = view.nodes.find((n) => q.motivating_ids.includes(n.id))?.requirement?.claim
    return subject
      ? 'Please clarify the intended scope for ' + line(subject) + '.'
      : 'Please clarify this conflicting decision.'
  }
  const stamp = (historical ? 'Historical revision ' : 'Revision ') + state.version
  const sections = output.sections.map((s) => ({
    heading: s.heading,
    items: s.rows.map(({ node, text }) => {
      const refs = node.requirement?.evidence ?? []
      const citations = refs.map((e) => {
        const origin = state.revisions.find((r) =>
          r.snapshot.sources.some((source) => source.id === e.source_id),
        )
        const n = origin?.version
        const source = (origin?.snapshot.sources.findIndex((s) => s.id === e.source_id) ?? -1) + 1
        return (
          'v' +
          n +
          ' · Source ' +
          source +
          ' · ' +
          e.start +
          '–' +
          e.end +
          (quotes ? ' “' + line(e.quote) + '”' : '')
        )
      })
      return { body: (s.pending ? 'To be confirmed · ' : '') + line(text), citations }
    }),
  }))
  if (view.questions.length)
    sections.push({
      heading: 'Clarification questions',
      items: view.questions.map((q, i) => ({ body: i + 1 + '. ' + question(q), citations: [] })),
    })
  const intro = [
    stamp,
    output.description,
    output.summary,
    view.partial ? 'Partial analysis · Review the original request' : '',
  ].filter(Boolean)
  function render(md: boolean) {
    const clean = md ? escape : line
    return [
      (md ? '# ' : '') + clean(view.project.title),
      ...intro.map(clean),
      ...sections.map((s) =>
        [
          (md ? '## ' : '') + s.heading,
          ...s.items.map(
            (i) => '- ' + clean(i.body) + i.citations.map((c) => '\n  ' + clean(c)).join(''),
          ),
        ].join('\n'),
      ),
    ].join('\n\n')
  }
  const revision = state.revisions.at(-1)!
  const prior = state.revisions.at(-2)
  const changes =
    revision.redlines?.map((l) => {
      const before = prior?.snapshot.requirements.find((r) => r.id === l.target)
      const after = revision.snapshot.requirements.find((r) => r.id === l.target)
      const change =
        after && before && after.claim !== before.claim
          ? line(before.claim) + ' → ' + line(after.claim)
          : line(after?.claim ?? l.category)
      return (
        l.kind +
        ' · ' +
        l.outcome +
        ' · ' +
        change +
        (quotes ? ' “' + line(l.evidence.quote) + '”' : '')
      )
    }) ??
    revision.event.affected_ids.flatMap((id) => {
      const old = prior?.snapshot.requirements.find((r) => r.id === id)
      const now = revision.snapshot.requirements.find((r) => r.id === id)
      const option = revision.snapshot.alternatives.find((a) => a.id === id)
      return now
        ? [(old ? line(old.claim) + ' → ' : '') + line(now.claim) + ' · ' + now.lifecycle]
        : option
          ? [option.label + ' · ' + option.lifecycle]
          : []
    })
  return {
    sections,
    intro,
    text: render(false),
    markdown: render(true),
    summary: [stamp, revision.event.reason, ...changes].join('\n'),
    checklist: output.checklist,
    message: view.questions.length
      ? [
          'Could you clarify the following?',
          ...view.questions.slice(0, 3).map((q, i) => i + 1 + '. ' + question(q)),
        ].join('\n')
      : '',
  }
}
