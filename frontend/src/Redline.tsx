import type { ProjectState } from './domain.generated'
import type { Meter } from './Split'

export type ReplyAction = 'analyse' | 'approve' | 'reject' | 'all' | 'inspect' | 'restore'
export function RedlinePanel({
  state,
  live,
  run,
  disabled,
  error,
  meter,
  focus,
  timeline,
  setTimeline,
}: {
  state: ProjectState
  live: ProjectState
  run: (action: ReplyAction, target?: string, revision?: number) => void
  disabled: boolean
  error: string
  meter?: Meter
  timeline: boolean
  setTimeline: (value: boolean) => void
  focus: (id: string) => void
}) {
  const head = state.revisions.at(-1)!
  const historical = state.version !== live.version
  const lines = head.redlines ?? []
  const source = head.snapshot.sources.find((s) => s.id === head.reply_id)
  const first = state.revisions.find((r) => r.reply_id === head.reply_id)
  const before = first?.reply_id ? state.revisions[first.version - 2] : state.revisions.at(-2)
  const label = (id: string) =>
    head.snapshot.requirements.find((r) => r.id === id)?.claim ??
    head.snapshot.alternatives.find((a) => a.id === id)?.label
  const count = lines.filter((l) => l.outcome === 'Pending').length
  return (
    <div className="redline">
      <section>
        <details
          className="versions"
          open={timeline}
          onToggle={(event) => setTimeline(event.currentTarget.open)}
        >
          <summary>Revision history · v{head.version}</summary>
          {[...live.revisions].reverse().map((r) => (
            <button
              key={r.version}
              disabled={disabled}
              aria-current={r.version === head.version}
              onClick={() => run('inspect', '', r.version)}
            >
              v{r.version} · {r.event.reason}
            </button>
          ))}
        </details>
        <small>
          {head.timestamp
            ? new Date(head.timestamp).toLocaleString()
            : 'Earlier snapshot · time unavailable'}
          {head.question_version ? ' · Questions v' + head.question_version : ''}
        </small>
        {historical && (
          <div className="actions">
            <button disabled={disabled} onClick={() => run('inspect', '', live.version)}>
              Back to current
            </button>
            <button disabled={disabled} onClick={() => run('restore', '', state.version)}>
              Restore v{state.version} as new
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {source && (
          <>
            <details open={!lines.length || historical}>
              <summary>Original client reply</summary>
              <blockquote>{source.text}</blockquote>
            </details>
          </>
        )}
        {!lines.length && <p>{head.event.reason}</p>}
        {head.version === 1 &&
          head.snapshot.sources.map((s) => <blockquote key={s.id}>{s.text}</blockquote>)}
        {!lines.length &&
          before &&
          head.event.affected_ids.map((id) => {
            const old = before.snapshot.requirements.find((r) => r.id === id)
            const now = head.snapshot.requirements.find((r) => r.id === id)
            return now ? (
              <p key={id}>
                {old?.claim ?? 'New'} → {now.claim} · {now.lifecycle}
              </p>
            ) : label(id) ? (
              <p key={id}>{label(id)}</p>
            ) : null
          })}
        {meter && !historical && (
          <details>
            <summary>Analysis details</summary>
            <small>
              {meter.attempts} call · {meter.latency_ms} ms · {meter.input_tokens ?? '–'} in /{' '}
              {meter.output_tokens ?? '–'} out
            </small>
          </details>
        )}
        {!historical && count > 1 && (
          <button className="ripple" disabled={disabled} onClick={() => run('all')}>
            Approve all eligible ({count})
          </button>
        )}
      </section>
      {lines.map((l) => {
        const old = before?.snapshot.requirements.find((r) => r.id === l.target)
        const pending = l.outcome === 'Pending'
        const affected = [...l.direct, ...l.potential]
        return (
          <section key={l.id}>
            <h3>
              {l.kind} · {l.outcome}
            </h3>
            {old && (
              <p className="before">
                <strong>Before</strong> · {old.claim} ({old.classification})
              </p>
            )}
            <p>
              {l.question_text && (
                <span>
                  Asked · {l.question_text}
                  <br />
                </span>
              )}
              {l.kind === 'Removal' ? 'Set aside' : l.category} · {l.verification}
            </p>
            <blockquote>
              <strong>{pending ? 'Proposed' : 'Client wording'}</strong> · {l.evidence.quote}
            </blockquote>
            {l.outcome === 'Accepted' && label(l.target) !== l.evidence.quote && (
              <p>
                After · {label(l.target)} (
                {head.snapshot.requirements.find((r) => r.id === l.target)?.lifecycle})
              </p>
            )}
            {l.options.map((id) => (
              <p key={id}>Choice · {label(id)}</p>
            ))}
            <details open={!!affected.length}>
              <summary>Scope Ripple · {affected.length} to reconsider</summary>
              {l.direct.map((id) => (
                <p key={id}>Direct · {label(id)}</p>
              ))}
              {l.potential.map((id) => (
                <p key={id}>Potential · {label(id)}</p>
              ))}
              {!affected.length && <p>No recorded downstream dependencies.</p>}
            </details>
            <div className="actions">
              {label(l.target) && <button onClick={() => focus(l.target)}>Locate</button>}
              {!historical && pending && (
                <button className="ripple" disabled={disabled} onClick={() => run('approve', l.id)}>
                  Approve
                </button>
              )}
              {!historical && (pending || l.outcome === 'Held') && (
                <button disabled={disabled} onClick={() => run('reject', l.id)}>
                  Reject
                </button>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
