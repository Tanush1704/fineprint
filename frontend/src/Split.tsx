import { useState } from 'react'
import type { Workspace, TreeNode } from './domain.generated'

export type Action = 'explore' | 'select' | 'other' | 'deactivate' | 'reconsider'
export type Meter = {
  attempts: number
  input_tokens: number | null
  output_tokens: number | null
  latency_ms: number
}
type Props = {
  view: Workspace
  parent: TreeNode
  busy: boolean
  error: string
  meter?: Meter
  run: (action: Action, target: string, label?: string) => void
  reveal: () => void
}
export function Split({ view, parent, busy, error, meter, run, reveal }: Props) {
  const [label, setLabel] = useState('')
  const choices = view.nodes.filter((n) => n.option && n.parent_id === parent.id)
  const cached = choices.some((n) => !n.outdated && n.option?.origin === 'AI')
  const eligible =
    parent.available &&
    ['Unclear', 'Missing'].includes(parent.requirement?.classification ?? '') &&
    view.decisions.some((d) => d.requirement_ids.includes(parent.id))
  const limits = view.nodes.filter(
    (n) =>
      n.available &&
      n.requirement?.classification === 'Confirmed' &&
      ['constraint', 'exclusion', 'deadline'].includes(n.requirement.category),
  )
  if (!eligible && !choices.length) return null
  return (
    <section className="split" aria-label="Split View">
      <h3>Split View</h3>
      {choices.length > 0 && (
        <>
          <p>
            {choices.some((n) => n.option?.lifecycle === 'Active')
              ? 'Client choice recorded · Other options remain unconfirmed'
              : 'Proposals only · Client confirmation pending'}
          </p>
          <button className="jump" onClick={reveal}>
            Reveal branches
          </button>
        </>
      )}
      {limits.length > 0 && (
        <details>
          <summary>Scope constraints</summary>
          {limits.map((n) => (
            <p key={n.id}>
              {n.requirement?.category} · {n.label}
            </p>
          ))}
        </details>
      )}
      {eligible && !cached && (
        <button className="ripple" disabled={busy} onClick={() => run('explore', parent.id)}>
          Explore interpretations
        </button>
      )}
      {busy && <p role="status">Updating interpretations…</p>}
      {error && (
        <>
          <p role="alert">{error}</p>
          <p>Scope is unchanged. Add your own proposal below or try Explore again when ready.</p>
        </>
      )}
      {choices.map((n) => {
        const o = n.option!
        const d = o.details
        const mode = view.groups.find((g) => g.id === o.group_id)?.mode
        return (
          <div key={o.id} className={'choice ' + o.lifecycle + (o.preferred ? ' preferred' : '')}>
            <small>
              {n.outdated
                ? 'Potentially outdated'
                : o.lifecycle === 'Inactive'
                  ? 'Inactive'
                  : o.preferred
                    ? 'Preferred proposal'
                    : o.lifecycle}{' '}
              · {o.origin} · {mode === 'Unknown' ? 'Relationship uncertain' : mode}
            </small>
            <h4>{n.label}</h4>
            {d && <p>{d.explanation}</p>}
            <p>
              <b>Possible scope</b> · {o.impact}
            </p>
            {d && (
              <details>
                <summary>Dependencies & decisions</summary>
                <p>Possible responsibilities · {d.responsibilities}</p>
                {d.dependencies.map((v, i) => (
                  <p key={i}>Potential dependency · {v}</p>
                ))}
                {d.follow_up.map((v, i) => (
                  <p key={i}>To clarify · {v}</p>
                ))}
                <p>
                  Based on revision {d.source_version}.{' '}
                  {d.further_expansion ? 'Additional branches available.' : 'No further branches.'}
                </p>
              </details>
            )}
            {mode === 'Exclusive' && !o.preferred && o.lifecycle === 'Proposed' && (
              <small>Preferring this sets aside competing proposals.</small>
            )}
            {o.lifecycle === 'Proposed' && (
              <div className="actions">
                {!o.preferred && !n.outdated && (
                  <button
                    disabled={busy}
                    aria-label={'Prefer ' + n.label}
                    onClick={() => run('select', n.id)}
                  >
                    Prefer
                  </button>
                )}
                <button
                  disabled={busy}
                  aria-label={'Set aside ' + n.label}
                  onClick={() => run('deactivate', n.id)}
                >
                  Set aside
                </button>
              </div>
            )}
            {o.lifecycle === 'Inactive' && !n.outdated && (
              <button
                disabled={busy}
                aria-label={'Reconsider ' + n.label}
                onClick={() => run('reconsider', n.id)}
              >
                Reconsider
              </button>
            )}
          </div>
        )
      })}
      {eligible && (
        <details className="other" open={!!error || undefined}>
          <summary>Other interpretation</summary>
          <input
            aria-label="Other interpretation"
            maxLength={64}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Describe your proposal"
          />
          <button disabled={busy || !label.trim()} onClick={() => run('other', parent.id, label)}>
            Add proposal
          </button>
        </details>
      )}
      {meter && (
        <details>
          <summary>Analysis details</summary>
          <small className="meter">
            {meter.attempts} model call{meter.attempts === 1 ? '' : 's'} · {meter.latency_ms} ms ·{' '}
            {meter.input_tokens ?? '—'} in / {meter.output_tokens ?? '—'} out
          </small>
        </details>
      )}
    </section>
  )
}
