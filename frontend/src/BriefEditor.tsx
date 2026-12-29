import { useState, useRef, useEffect, useMemo } from 'react'
import { brief } from './brief'
import type { Workspace, TreeNode } from './domain.generated'

export type Draft = { target?: string; version: number; claim: string; category?: string }
export function Clipboard({ label, text }: { label: string; text: string }) {
  const [feedback, set] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      className="copy-action"
      aria-label={label}
      disabled={!text}
      onClick={async () => {
        clearTimeout(timer.current)
        try {
          await navigator.clipboard.writeText(text)
          set('Copied')
        } catch {
          set('Clipboard blocked')
        }
        timer.current = window.setTimeout(() => set(''), 3000)
      }}
    >
      <span aria-live="polite">{feedback || label}</span>
    </button>
  )
}

type Props = {
  view: Workspace
  selected: string | null
  show: (id: string) => void
  draft: Draft | null
  change: (v: Draft | null) => void
  save: () => void
  saving: boolean
  notice: string
  full: boolean
}
export function Brief({ view, selected, show, draft, change, save, saving, notice, full }: Props) {
  const output = useMemo(() => brief(view), [view])
  const [check, setCheck] = useState(false)
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, full, view.version])
  const edit = (node?: TreeNode) =>
    change({
      target: node?.id,
      claim: node?.requirement?.claim ?? '',
      version: view.version,
      ...(!node ? { category: 'deliverable' } : {}),
    })
  const editor = draft && (
    <div className="editor">
      {!draft.target && (
        <select
          disabled={saving}
          aria-label="Item type"
          value={draft.category}
          onChange={(e) => change({ ...draft, category: e.target.value })}
        >
          {[
            'deliverable',
            'feature',
            'constraint',
            'responsibility',
            'deadline',
            'exclusion',
            'overview',
          ].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
      <input
        disabled={saving}
        autoFocus
        maxLength={500}
        aria-label="Scope wording"
        value={draft.claim}
        onChange={(e) => change({ ...draft, claim: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Escape') change(null)
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && draft.claim.trim()) save()
        }}
      />
      <p>
        {draft.target
          ? 'Minor formatting keeps evidence. New wording needs client confirmation.'
          : 'New items are proposals until confirmed by the client.'}
      </p>
      <div>
        <button disabled={saving || !draft.claim.trim()} className="primary" onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button disabled={saving} onClick={() => change(null)}>
          Cancel
        </button>
      </div>
      {notice && <p role="alert">{notice}</p>}
    </div>
  )
  return (
    <article className="brief">
      {full && (
        <>
          <small>PROJECT BRIEF / REVISION {view.version}</small>
          <h1>{view.project.title}</h1>
        </>
      )}
      {full && output.description && <p className="intro">{output.description}</p>}
      {output.summary && <p className="overview">{output.summary}</p>}
      <div className="actions">
        <Clipboard label="Copy brief" text={output.document} />
        <button disabled={!!draft || saving} onClick={() => edit()}>
          ＋ Add item
        </button>
        {output.checklist && (
          <button aria-expanded={check} onClick={() => setCheck(!check)}>
            Checklist
          </button>
        )}
      </div>
      {!draft && notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {draft && !draft.target && editor}
      {check && output.checklist && (
        <section className="checklist">
          <h3>Deliverables checklist</h3>
          <p>Confirmed scope · Completion is untracked</p>
          {output.checklist.split('\n').map((s, i) => (
            <div key={i}>□ {s.slice(6)}</div>
          ))}
          <Clipboard label="Copy checklist" text={output.checklist} />
        </section>
      )}
      {!output.sections.length && <p>No scope items yet.</p>}
      {output.sections.map((s) => (
        <section key={s.heading} className={s.heading === 'Open decisions' ? 'decisions' : ''}>
          <h3>
            {s.heading}
            {s.heading === 'Open decisions' ? ' (' + s.rows.length + ')' : ''}
          </h3>
          {s.pending && <small>To be confirmed</small>}
          {s.rows.map(({ node, text }, i) =>
            s.heading !== 'Preferred interpretations' &&
            draft?.target === node.id &&
            s.rows.findIndex((r) => r.node.id === node.id) === i ? (
              <div key={node.id}>{editor}</div>
            ) : (
              <div className="entry" key={i}>
                <button
                  className="line"
                  ref={selected === node.id ? active : null}
                  aria-current={selected === node.id}
                  onClick={() => show(node.id)}
                >
                  <span aria-hidden="true">
                    {s.pending ? '○' : s.heading === 'Explicit exclusions' ? '−' : '✓'}
                  </span>
                  <span>
                    {node.requirement?.origin === 'Freelancer' && (
                      <small>Proposed {node.requirement.category} · </small>
                    )}
                    {s.pending &&
                      node.requirement?.origin !== 'Freelancer' &&
                      s.heading === 'Open decisions' && (
                        <small>{node.requirement?.classification} · </small>
                      )}
                    {text}
                  </span>
                </button>
                <button
                  hidden={s.heading === 'Preferred interpretations'}
                  className="pencil"
                  disabled={!!draft || saving}
                  aria-label={'Edit ' + node.label}
                  title="Edit"
                  onClick={() => edit(node)}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d="M3 17l1-5L14 2l4 4L8 16zM12 4l4 4" />
                  </svg>
                </button>
              </div>
            ),
          )}
        </section>
      ))}
      {output.questions && (
        <section>
          <h3>Clarification questions</h3>
          <small>Question list v{view.version} · use this version for numbered replies</small>
          <ol>
            {view.questions.map((q) => (
              <li key={q.id}>
                {q.text}
                <details className="whylist">
                  <summary>Why ask?</summary>
                  {q.reason}
                </details>
              </li>
            ))}
          </ol>
          <div className="actions">
            <Clipboard label="Copy questions" text={output.questions} />
            <Clipboard
              label="Copy client message"
              text={'Could you clarify the following?\n' + output.questions}
            />
          </div>
        </section>
      )}
    </article>
  )
}
