import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { ProjectState, Workspace, Ripple, TreeNode } from './domain.generated'
import { indexTree, status } from './layout'
import { Tree, Icon, Leaf } from './Tree'
import { matchesEvidence } from './evidence'
import './style.css'

type Result = { workspace: Workspace; state: ProjectState }
const sampleNames = ['mixed', 'crowded']
async function get<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(55000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok)
    throw Error(
      typeof data?.detail === 'string'
        ? data.detail
        : 'The analysis service is unavailable. Check the backend and try again.',
    )
  if (!data) throw Error('The service returned an unreadable response.')
  return data
}
function message(e: unknown) {
  return e instanceof TypeError
    ? 'Cannot reach the server. Check the connection and retry.'
    : e instanceof Error
      ? e.message
      : 'Please try again.'
}

function Copy({ text }: { text: string }) {
  const [notice, setNotice] = useState('Copy question')
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setNotice('Copied')
        } catch {
          setNotice('Select text to copy')
        }
        setTimeout(() => setNotice('Copy question'), 2200)
      }}
    >
      <Icon name="copy" />
      {notice}
    </button>
  )
}
function Wordmark() {
  return (
    <span className="wordmark">
      fineprint<span>.</span>
    </span>
  )
}
function Mark({ node }: { node: TreeNode }) {
  return (
    <svg aria-hidden="true" width="21" height="21" viewBox="-12 -12 24 24">
      <Leaf node={node} />
    </svg>
  )
}

function Desk({ data, demo, back }: { data: Result; demo: boolean; back: () => void }) {
  const { workspace: view, state } = data
  const req = state.revisions.at(-1)!.snapshot.sources[0]?.text
  const [selected, select] = useState<string | null>(null)
  const [panel, setPanel] = useState(window.innerWidth > 750)
  const [width, setWidth] = useState(30)
  const [evidence, setEvidence] = useState(false)
  const [ripple, setRipple] = useState<Ripple | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const index = indexTree(view)
  const current = selected ? index.get(selected) : null
  const impact = ripple?.changed_id === selected ? ripple : null
  const links = view.links.filter((l) => l.source === selected || l.target === selected)
  const decisionIds = new Set(view.decisions.flatMap((d) => d.requirement_ids))
  const question = view.next_question
  const show = (id: string) => {
    select(id)
    setPanel(true)
    setEvidence(true)
    setErr('')
    setRipple(null)
  }
  const list = (heading: string, items: TreeNode[]) =>
    items.length > 0 && (
      <section>
        <h3>{heading}</h3>
        {items.map((n) => (
          <button
            aria-current={selected === n.id}
            className="line"
            key={n.id}
            onClick={() => show(n.id)}
          >
            <Mark node={n} />
            {n.label}
          </button>
        ))}
      </section>
    )
  const nodes = (ids: string[]) => ids.map((i) => index.get(i)!)
  const resize = (v: number) => setWidth(Math.max(23, Math.min(49, v)))
  return (
    <div
      className="desk"
      style={{ '--inspector': panel ? width + '%' : '0px' } as React.CSSProperties}
    >
      <header>
        <Wordmark />
        <span className="slash">/</span>
        <strong className="project">{view.project.title}</strong>
        <span className="count">
          {view.open_decisions} {view.open_decisions === 1 ? 'decision' : 'decisions'} open
        </span>
        {demo && <span className="demo">Synthetic demo</span>}
        <button onClick={back} className="new">
          <Icon name="back" />
          Request
        </button>
      </header>
      <div className="left">
        <details className="request">
          <summary>
            <Icon name="down" />
            Original request <span>{req}</span>
          </summary>
          <div>{req}</div>
        </details>
        {view.partial && (
          <div role="alert" className="partial">
            Partial analysis · Review the full original request before relying on this tree.
          </div>
        )}
        <Tree
          view={view}
          selected={selected}
          onSelect={show}
          impacts={impact ? [...impact.direct, ...impact.indirect].map((e) => e.id) : []}
          panel={panel}
          togglePanel={() => setPanel(!panel)}
        />
        <div className="next">
          <b>Next question</b>
          <span>
            {question?.text ??
              (view.partial
                ? 'Review the original request first.'
                : 'No client questions are ready.')}
          </span>
          {question && <Copy text={question.text} />}
        </div>
        <div className="reply">
          <input
            aria-label="Client reply"
            disabled
            placeholder="Client replies · Coming in CP-08"
          />
          <button disabled>
            <Icon name="send" />
            Review reply
          </button>
        </div>
      </div>
      {panel && (
        <aside aria-label="Project inspector">
          <div
            role="separator"
            aria-label="Inspector width"
            aria-orientation="vertical"
            aria-valuenow={Math.round(width)}
            aria-valuemin={23}
            aria-valuemax={49}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                resize(width + (e.key === 'ArrowLeft' ? 2 : -2))
              }
            }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(100 - (100 * e.clientX) / window.innerWidth)
            }}
          />
          <div className="inspector-head">
            <h2>Project brief</h2>
            <button aria-label="Close inspector" onClick={() => setPanel(false)}>
              <Icon name="panel" />
            </button>
          </div>
          <div className="tabs">
            <button aria-pressed={!evidence} onClick={() => setEvidence(false)}>
              Brief
            </button>
            <button aria-pressed={evidence} onClick={() => setEvidence(true)}>
              Evidence
            </button>
          </div>
          <div className="scroll" key={String(evidence) + selected}>
            {!evidence ? (
              <>
                {list('Confirmed deliverables', nodes(view.deliverables.map((r) => r.id)))}
                {list(
                  'Other confirmed requirements',
                  view.nodes.filter(
                    (n) =>
                      n.available &&
                      n.requirement?.classification === 'Confirmed' &&
                      !['deliverable', 'exclusion'].includes(n.requirement.category),
                  ),
                )}
                {list('Explicit exclusions', nodes(view.exclusions.map((r) => r.id)))}
                {view.decisions.length > 0 && (
                  <section className="decisions">
                    <h3>Open decisions ({view.open_decisions})</h3>
                    {view.decisions.map((d, i) => {
                      const n = index.get(d.requirement_ids[0])!
                      const id = selected && d.requirement_ids.includes(selected) ? selected : n.id
                      return (
                        <button
                          key={i}
                          className="line"
                          title={d.text}
                          aria-current={id === selected}
                          onClick={() => show(id)}
                        >
                          <Mark node={n} />
                          {view.decisions.filter((other) => other.requirement_ids[0] === n.id)
                            .length > 1
                            ? d.text
                            : n.label}
                        </button>
                      )
                    })}
                  </section>
                )}
                {list(
                  'Needs review',
                  view.nodes.filter(
                    (n) =>
                      n.available &&
                      n.requirement &&
                      !decisionIds.has(n.id) &&
                      n.requirement.classification !== 'Confirmed',
                  ),
                )}
                {!view.nodes.some((n) => n.requirement) && <p>No requirements extracted.</p>}
                <section>
                  <h3>Source evidence</h3>
                  <p>Select a leaf to inspect its exact source and relationships.</p>
                </section>
              </>
            ) : !current ? (
              <p>Select a leaf in the tree to see its evidence.</p>
            ) : (
              <>
                <section>
                  <div className="status">
                    <Mark node={current} />
                    {status(current)}
                    {current.requirement?.lifecycle === 'Proposed' ? ' · Proposed' : ''}
                  </div>
                  <h3 className="claim">{current.label}</h3>
                  {current.requirement &&
                    current.requirement.claim.toLowerCase() !== current.label.toLowerCase() && (
                      <p>{current.requirement.claim}</p>
                    )}
                  {current.requirement && (
                    <p>
                      {current.requirement.category} · {current.requirement.classification} ·{' '}
                      {current.requirement.origin} · {current.requirement.review}
                    </p>
                  )}
                  {current.option && (
                    <p>
                      {current.option.origin} · {current.option.impact}
                    </p>
                  )}
                  {current.expansion === 'Unexpanded' && (
                    <p>Unexpanded · New interpretations will be available in CP-07.</p>
                  )}
                </section>
                <section>
                  <h3>Source evidence</h3>
                  {current.requirement?.evidence.length ? (
                    current.requirement.evidence.map((ref, i) => (
                      <div key={i}>
                        <blockquote>{ref.quote}</blockquote>
                        <small>
                          {ref.source_id} · Revision {view.version} · Characters {ref.start}–
                          {ref.end} (end excluded)
                        </small>
                      </div>
                    ))
                  ) : (
                    <p>No supporting quotation recorded.</p>
                  )}
                </section>
                <section>
                  <h3>Relationships</h3>
                  {current.parent_id && <p>Parent · {index.get(current.parent_id)?.label}</p>}
                  {current.child_ids.length > 0 && (
                    <p>
                      Branches ·{' '}
                      {nodes([...current.child_ids])
                        .map((n) => n.label)
                        .join(', ')}
                    </p>
                  )}
                  {links
                    .filter((l) => l.relation !== 'Hierarchy')
                    .map((l, i) => (
                      <p key={i}>
                        {l.relation === 'Conditional'
                          ? 'Conditional'
                          : l.target === selected
                            ? 'Requires'
                            : 'Required by'}{' '}
                        · {index.get(l.target === selected ? l.source : l.target)?.label}
                      </p>
                    ))}
                </section>
                {current.requirement && (
                  <section>
                    <button
                      className="ripple"
                      disabled={loading}
                      onClick={async () => {
                        if (impact) {
                          setRipple(null)
                          return
                        }
                        setLoading(true)
                        setErr('')
                        try {
                          setRipple(
                            await get<Ripple>('/scope/ripple', { state, changed_id: selected }),
                          )
                        } catch (e) {
                          setErr(message(e))
                        } finally {
                          setLoading(false)
                        }
                      }}
                    >
                      {loading ? 'Checking…' : impact ? 'Hide Scope Ripple' : 'Show Scope Ripple'}
                    </button>
                    {err && <p role="alert">{err}</p>}
                    {impact && (
                      <>
                        {!impact.direct.length && !impact.indirect.length && (
                          <p>No affected branches recorded.</p>
                        )}
                        {[...impact.direct, ...impact.indirect].map((i) => (
                          <p key={i.id}>
                            {i.distance === 1 ? 'Direct' : 'Indirect'} · {index.get(i.id)?.label} ·{' '}
                            {i.certainty}
                          </p>
                        ))}
                        <p>
                          {impact.unaffected.length} unaffected · {impact.reconsider.length} to
                          reconsider
                        </p>
                      </>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  )
}

function App() {
  const [project, setProject] = useState('')
  const [text, setText] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [demo, setDemo] = useState(false)
  const [err, setErr] = useState('')
  async function run(sample?: string) {
    if (loading) return
    setLoading(true)
    setErr('')
    setDemo(!!sample)
    try {
      const data = sample
        ? await get<Result>('/synthetic-' + sample + '.json')
        : await get<Result>('/analyse/verified', {
            text,
            source_id: 'request',
            title: project.trim() || 'Untitled project',
          })
      const index = indexTree(data.workspace)
      if (
        !data.state?.revisions?.length ||
        data.state.version !== data.workspace.version ||
        data.state.project.id !== data.workspace.project.id
      )
        throw Error('The project revision does not match the workspace.')
      const snapshot = data.state.revisions.at(-1)!.snapshot
      const view = data.workspace
      if (
        !Array.isArray(snapshot.sources) ||
        !Array.isArray(view.links) ||
        !Array.isArray(view.decisions) ||
        view.decisions.length !== view.open_decisions ||
        view.decisions.some(
          (d) =>
            !d.requirement_ids.length ||
            d.requirement_ids.some((id: string) => !index.get(id)?.requirement),
        ) ||
        !Array.isArray(view.exclusions) ||
        !Array.isArray(view.deliverables) ||
        [...view.exclusions, ...view.deliverables].some((r) => !index.get(r.id)?.requirement) ||
        view.nodes.some(
          (n) =>
            n.requirement &&
            (!Array.isArray(n.requirement.evidence) ||
              n.requirement.evidence.some((ref) => !matchesEvidence(ref, snapshot.sources))),
        )
      )
        throw Error('Invalid workspace or source evidence.')
      setResult(data)
    } catch (e) {
      setErr(message(e))
    } finally {
      setLoading(false)
    }
  }
  if (result) return <Desk data={result} demo={demo} back={() => setResult(null)} />
  return (
    <div className="start">
      <header>
        <Wordmark />
        <span className="motto">Clarity before commitment.</span>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) void run()
        }}
      >
        <h1>What did your client ask for?</h1>
        <p>Turn their message into a scope tree and see what needs clarifying.</p>
        <label>
          Project name <small>Optional</small>
          <input
            disabled={loading}
            value={project}
            onChange={(e) => setProject(e.target.value)}
            maxLength={80}
            placeholder="e.g. Willow Bakery"
          />
        </label>
        <label>
          Client request
          <textarea
            disabled={loading}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the original message here…"
            maxLength={4000}
            rows={6}
          />
        </label>
        <div className="submit">
          <small>
            Sent to the configured AI provider.
            <br />
            Remove sensitive details first.
          </small>
          <button className="primary" disabled={!text.trim() || loading}>
            {loading && !demo ? 'Analysing…' : 'Build scope tree'}
            <Icon name="arrow" />
          </button>
        </div>
        {loading && (
          <p role="status">
            {demo ? 'Loading synthetic demo…' : 'Checking the request and its evidence…'}
          </p>
        )}
        {err && <p role="alert">{err}</p>}
        <div className="samples">
          <span>Synthetic demos</span>
          {sampleNames.map((s, i) => (
            <button key={s} type="button" disabled={loading} onClick={() => run(s)}>
              {i ? 'Crowded tree' : 'Willow Bakery'}
            </button>
          ))}
        </div>
      </form>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
