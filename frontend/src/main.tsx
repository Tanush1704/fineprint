import { confirmedItems, reviewItems } from './brief'
import { Projects } from './Projects'
import { ExportMenu } from './ExportMenu'
import { useSave } from './useSave'
import { pack, load, read, type Session } from './storage'
import { RedlinePanel, type ReplyAction } from './Redline'
import { Split, type Action, type Meter } from './Split'
import { Brief, Clipboard, type Draft } from './BriefEditor'
import { useState, useRef, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { ProjectState, Workspace, Ripple } from './domain.generated'
import { indexTree, status } from './layout'
import { Tree, Icon } from './Tree'
import { Leaf } from './Endings'
import { matchesEvidence } from './evidence'
import '@fontsource-variable/inter'
import {
  PanelLeft,
  ChevronDown,
  GitFork,
  FileText,
  History,
  ChevronLeft,
  ChevronRight,
  Orbit,
  FolderOpen,
  CheckCircle2,
  CircleHelp,
  ScanEye,
} from 'lucide-react'
import './style.css'
import './graphite.css'
import './living.css'

type Result = { workspace: Workspace; state: ProjectState }
const sampleNames = ['mixed', 'crowded']
async function get<T>(url: string, body?: unknown, record?: (usage: Meter) => void): Promise<T> {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(55000),
  })
  const data = await response.json().catch(() => null)
  if (data?.usage) record?.(data.usage)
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
      aria-live="polite"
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
      <GitFork size={23} strokeWidth={1.7} />
      Fineprint<span>.</span>
    </span>
  )
}
function Desk({ data, demo, back }: { data: Session; demo: boolean; back: () => void }) {
  const prefs = data.row?.backup.preferences
  const [head, setHead] = useState<Result>(data)
  const [archive, setArchive] = useState<Result | null>(null)
  const { workspace: view, state } = archive ?? head
  const [timeline, setTimeline] = useState(false)
  const [review, setReview] = useState(prefs?.review ?? false)
  const [reply, setReply] = useState(prefs?.reply ?? '')
  const [questionVersion, setQuestionVersion] = useState(prefs?.questionVersion ?? 0)
  const [activeQuestion, setActiveQuestion] = useState(prefs?.activeQuestion)
  const [feedback, setFeedback] = useState('')
  const [amending, setAmending] = useState(false)
  const [replyError, setReplyError] = useState('')
  const [usage, setUsage] = useState<Meter>()
  const numbered = /^\s*\d{1,3}[.):-]\s+/m.test(reply)
  const reviews = useMemo(() => reviewItems(view), [view])
  const reviewCount = reviews.length
  const changes = state.revisions.at(-1)!.redlines ?? []
  const pending = changes.some((l) => l.outcome === 'Pending')
  const [full, setFull] = useState(prefs?.full ?? false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const [reveal, setReveal] = useState(0)
  const req = state.revisions.at(-1)!.snapshot.sources[0]?.text
  const [selected, select] = useState<string | null>(prefs?.selected ?? null)
  const [panel, setPanel] = useState(window.innerWidth > 900 && (prefs?.panel ?? false))
  const [compact, setCompact] = useState(window.innerWidth <= 900)
  const inspector = useRef<HTMLElement>(null)
  const [why, setWhy] = useState(false)
  useEffect(() => {
    const media = matchMedia('(max-width: 900px)')
    const adjust = () => {
      setCompact(media.matches)
      setDrawer(false)
      setPreview(null)
      setFilter(null)
      if (media.matches) setPanel(false)
    }
    media.addEventListener('change', adjust)
    return () => media.removeEventListener('change', adjust)
  }, [full])
  useEffect(() => {
    if (!panel || !compact) return
    const prior = document.activeElement
    const box = inspector.current!
    box.querySelector('button')?.focus()
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !box.querySelector('.editor')) setPanel(false)
      if (e.key === 'Tab') {
        const stops = Array.from(
          box.querySelectorAll<HTMLElement>(
            'button:enabled,input:enabled,summary,select:enabled,textarea:enabled',
          ),
        ).filter((el) => el.getClientRects().length)
        const first = stops[0],
          last = stops.at(-1)
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('keydown', close)
      if (
        prior !== document.body &&
        prior?.isConnected &&
        (prior instanceof HTMLElement || prior instanceof SVGElement)
      )
        prior.focus({ preventScroll: true })
      else
        (
          document.querySelector<HTMLElement | SVGGElement>(
            '.line[aria-current=true],.map [aria-pressed=true]',
          ) ?? document.querySelector<HTMLElement>('button[aria-label="Open inspector"]')
        )?.focus({ preventScroll: true })
    }
  }, [panel, compact])
  const [width, setWidth] = useState(prefs?.width ?? 30)
  const [evidence, setEvidence] = useState(prefs?.evidence ?? false)
  const rippleRequest = useRef(0)
  useEffect(() => {
    setLoading(false)
    setErr('')
    return () => {
      rippleRequest.current++
    }
  }, [state, selected])
  const [ripple, setRipple] = useState<Ripple | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [splitError, setSplitError] = useState('')
  const [meters, setMeters] = useState<Record<string, Meter>>({})
  const [alternatives, setAlternatives] = useState(prefs?.alternatives ?? false)
  const [branches, setBranches] = useState(new Set<string>(prefs?.branches))
  const [unfold, setUnfold] = useState<string | null>(null)
  const [manualFold, setFold] = useState<Set<string> | null>(
    prefs?.fold ? new Set(prefs.fold) : null,
  )
  const livePrefs = useRef(prefs)
  if (!archive)
    livePrefs.current = {
      width,
      panel,
      full,
      evidence,
      review,
      alternatives,
      branches: [...branches],
      fold: manualFold ? [...manualFold] : null,
      selected,
      reply,
      questionVersion,
      activeQuestion,
    }
  const backup = pack(head.state, demo, livePrefs.current!)
  const local = useSave(backup, head.workspace.open_decisions, data.row)
  const index = useMemo(() => indexTree(view), [view])
  const current = selected ? index.get(selected) : null
  useEffect(() => {
    if (selected && !current) {
      select(null)
      setEvidence(false)
    }
  }, [selected, current])
  const owner = current?.option ? index.get(current.parent_id!) : current
  const expose = (id: string) => {
    setBranches((old) => new Set(old).add(id))
    setUnfold(id)
    setReveal((n) => n + 1)
    select(id)
    setFull(false)
  }
  const runReply = async (action: ReplyAction, target = '', revision = 0) => {
    if (lock.current) return
    setDrawer(false)
    setFeedback('')
    if (action !== 'analyse' || draft) {
      setPanel(true)
      setReview(true)
    }
    if (action !== 'inspect') setTimeline(false)
    setReplyError('')
    if (draft) {
      setReplyError('Finish your brief edit first.')
      return
    }
    lock.current = true
    setBusy(true)
    if (action === 'analyse') setUsage(undefined)
    try {
      const historic = action === 'inspect'
      const next = await get<Result>(
        '/scope/reply',
        {
          state: head.state,
          version: head.state.version,
          action,
          target,
          question:
            action === 'analyse' && question
              ? {
                  id: question.id,
                  requirement_id: question.motivating_ids[0],
                  text: question.text,
                  version: head.state.version,
                }
              : undefined,
          revision: action === 'analyse' && numbered ? questionVersion : revision,
          text: action === 'analyse' ? reply : '',
        },
        setUsage,
      )
      if (
        next.state.project.id !== head.state.project.id ||
        next.state.version !== (historic ? revision : head.state.version + 1) ||
        next.workspace.version !== next.state.version
      )
        throw Error('Stale response. Reopen Redline.')
      const nodes = indexTree(next.workspace)
      const snapshot = next.state.revisions.at(-1)!.snapshot
      if (
        next.state.revisions
          .at(-1)
          ?.redlines?.some((l) => !matchesEvidence(l.evidence, snapshot.sources)) ||
        snapshot.requirements.some((r) =>
          r.evidence.some((e) => !matchesEvidence(e, snapshot.sources)),
        )
      )
        throw Error('Could not verify reply evidence.')
      if (
        action === 'analyse' &&
        !snapshot.sources.some(
          (s) => s.id === next.state.revisions.at(-1)?.reply_id && s.text === reply,
        )
      )
        throw Error('Mismatched reply source.')
      if (!historic) setHead(next)
      setArchive(historic && revision !== head.state.version ? next : null)
      if (action === 'analyse') {
        setReply('')
        setQuestionVersion(0)
        setAmending(false)
        const lines = next.state.revisions.at(-1)?.redlines ?? []
        const same = next.workspace.questions.some((q) => q.id === question?.id)
        setActiveQuestion(same ? question?.id : undefined)
        if (lines.length && lines.every((l) => l.question_id && l.outcome !== 'Pending')) {
          const held = lines.find((l) => l.outcome === 'Held')
          setFeedback(held?.verification ?? (same ? lines[0].verification : 'Answer saved'))
          setRipple(null)
          return
        }
      } else if (!historic) setActiveQuestion(undefined)
      if (action === 'restore') setUsage(undefined)
      setReview(true)
      setPanel(true)
      setRipple(null)
      const rev = next.state.revisions.at(-1)!
      if (rev.redlines?.length && rev.redlines.every((l) => l.question_id)) return
      setBranches(new Set())
      const id =
        rev.redlines?.find((l) => l.id === target)?.target ??
        rev.redlines?.[0]?.target ??
        rev.event.affected_ids.find((i) => nodes.get(i)?.requirement)
      if (id && nodes.has(id)) {
        if (nodes.get(id)?.requirement?.lifecycle === 'Inactive') setAlternatives(true)
        expose(id)
      } else {
        select(null)
        setUnfold(null)
      }
    } catch (e) {
      setPanel(true)
      setReview(true)
      setReplyError(message(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const interpret = async (action: Action, target: string, label?: string, subject = owner) => {
    if (archive || pending || lock.current || !subject) return
    if (draft) {
      setSplitError('Save or cancel the brief edit first.')
      return
    }
    lock.current = true
    setBusy(true)
    setSplitError('')
    try {
      const result = await get<
        Result & { parent: string; ripple: Ripple; usage: Meter | null; cached: boolean }
      >(
        '/scope/interpretations',
        { state, version: state.version, action, target, label },
        (usage) =>
          setMeters((m) => {
            const previous = m[subject.id]
            if (!previous) return { ...m, [subject.id]: usage }
            return {
              ...m,
              [subject.id]: {
                attempts: previous.attempts + usage.attempts,
                latency_ms: previous.latency_ms + usage.latency_ms,
                input_tokens:
                  previous.input_tokens === null || usage.input_tokens === null
                    ? null
                    : previous.input_tokens + usage.input_tokens,
                output_tokens:
                  previous.output_tokens === null || usage.output_tokens === null
                    ? null
                    : previous.output_tokens + usage.output_tokens,
              },
            }
          }),
      )
      if (
        result.state.project.id !== state.project.id ||
        result.parent !== subject.id ||
        result.state.version !== state.version + (result.cached ? 0 : 1) ||
        result.workspace.version !== result.state.version ||
        !indexTree(result.workspace).has(subject.id)
      )
        throw Error('Stale response. Reopen this decision.')
      setUsage(undefined)
      setHead({ state: result.state, workspace: result.workspace })

      setNotice('')
      setRipple(action === 'select' ? result.ripple : null)
      expose(subject.id)
      setEvidence(true)
    } catch (e) {
      setSplitError(message(e))
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const impact = ripple?.changed_id === selected ? ripple : null
  const links = view.links.filter((l) => l.source === selected || l.target === selected)

  const [rail, setRail] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const railToggle = useRef<HTMLButtonElement>(null)
  const railOpen = !full && (compact ? drawer : rail)
  const reviewIds = useMemo(() => new Set(reviews.map((n) => n.id)), [reviews])
  function hideRail() {
    if (compact) setDrawer(false)
    else setRail(false)
    setPreview(null)
    setFilter(null)
    railToggle.current?.focus()
  }
  const step = Math.max(
    0,
    view.questions.findIndex((q) => q.id === activeQuestion),
  )
  const complete =
    !archive &&
    !view.partial &&
    !pending &&
    !view.open_decisions &&
    !reviewCount &&
    !changes.some((l) => l.outcome === 'Held')
  const navigateQuestion = (index: number) => {
    setFeedback('')
    setWhy(false)
    setActiveQuestion(view.questions[index]?.id)
  }
  const [filter, setFilter] = useState<number | null>(null)
  useEffect(() => {
    setPreview(null)

    setFilter(null)
    setWhy(false)
  }, [view])
  const question = view.questions[step] ?? view.next_question
  const choice = question?.motivating_ids
    .map((id) => index.get(id))
    .find(
      (n) =>
        n?.available &&
        ['Unclear', 'Missing'].includes(n.requirement?.classification ?? '') &&
        view.decisions.some((d) => d.requirement_ids.includes(n.id)),
    )
  const groups = [
    {
      name: 'Confirmed',
      icon: CheckCircle2,
      rows: confirmedItems(view).map((n) => [n.id]),
    },
    {
      name: 'Open decisions',
      icon: CircleHelp,
      rows: view.decisions.map((d) => d.requirement_ids),
    },
    { name: 'Needs review', icon: ScanEye, rows: reviews.map((n) => [n.id]) },
  ]
  const matching = preview || !railOpen || filter === null ? null : groups[filter].rows.flat()
  const sections = new Map<string, { ids: readonly string[]; decision: number }[]>()
  if (filter !== null)
    groups[filter].rows.forEach((ids, decision) => {
      const node = index.get(ids[0])!
      let parent = node.parent_id ? index.get(node.parent_id) : null
      while (parent?.parent_id && parent.parent_id !== view.root_id)
        parent = index.get(parent.parent_id)
      const category = node.requirement?.category ?? 'Scope'
      const labels: Record<string, string> = {
        feature: 'Capabilities',
        responsibility: 'Responsibilities',
        deadline: 'Dates',
        constraint: 'Constraints',
        deliverable: 'Deliverables',
      }
      const name =
        parent && parent.id !== view.root_id
          ? parent.label
          : Object.hasOwn(labels, category)
            ? labels[category]
            : category[0].toUpperCase() + category.slice(1)
      const rows = sections.get(name) ?? []
      rows.push({ ids, decision })
      sections.set(name, rows)
    })
  const closePanel = () => {
    setPanel(false)
    select(null)
    setReview(false)
    setRipple(null)
  }

  const show = (id: string) => {
    setDrawer(false)
    if (busy) return
    setReview(false)
    setUnfold(null)
    setSplitError('')
    select(id)
    setPanel(true)
    setEvidence(true)
    setErr('')
    setRipple(null)
  }
  const switchView = (doc: boolean) => {
    if (lock.current) return
    setFilter(null)
    setReview(false)
    setDrawer(false)
    setPreview(null)
    setFull(doc)
    setPanel(!doc && !!draft)
    setEvidence(false)
    setReveal((n) => n + 1)
  }
  const save = async () => {
    if (archive || pending || !draft || lock.current) return
    lock.current = true
    setSaving(true)
    try {
      if (draft.version !== state.version) throw Error('Reopen this edit on the current revision.')
      const next = await get<Result & { changed_id: string; effect: string }>('/scope/edit', {
        state,
        ...draft,
      })
      if (
        next.state.version !== draft.version + 1 ||
        next.state.project.id !== state.project.id ||
        next.workspace.version !== next.state.version ||
        !indexTree(next.workspace).has(next.changed_id)
      )
        throw Error('Unexpected revision. Edit was not applied.')
      setUnfold(null)
      setUsage(undefined)
      setHead({ state: next.state, workspace: next.workspace })
      setRipple(null)
      select(next.changed_id)
      setReveal((n) => n + 1)
      setEvidence(false)
      setPanel(!full)
      setDraft(null)
      setNotice(
        next.effect === 'Editorial'
          ? 'Formatting updated · Evidence retained'
          : 'Proposal saved · To be confirmed by the client',
      )
    } catch (e) {
      setNotice(message(e))
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  const brief = (
    <Brief
      view={view}
      selected={selected}
      show={(id) => {
        show(id)
        setReveal((n) => n + 1)
      }}
      draft={draft}
      change={(d) => {
        setNotice('')
        setDraft(d)
      }}
      save={save}
      saving={saving || busy || !!archive || pending}
      notice={notice}
      full={full}
    />
  )
  const tabs = (
    <>
      {!full && (
        <button
          ref={railToggle}
          className="railToggle"
          aria-expanded={railOpen}
          aria-label={railOpen ? 'Collapse project scope' : 'Open project scope'}
          title="Project scope"
          onClick={() => {
            if (railOpen) hideRail()
            else if (compact) {
              setDrawer(true)
              requestAnimationFrame(() =>
                document.querySelector<HTMLButtonElement>('.scopeRail button')?.focus(),
              )
            } else setRail(true)
          }}
        >
          <PanelLeft size={17} />
        </button>
      )}
      <div className="modes">
        <button aria-pressed={!full} onClick={() => switchView(false)}>
          <GitFork size={16} />
          Tree
        </button>
        <button aria-pressed={full} onClick={() => switchView(true)}>
          <FileText size={16} />
          Document
        </button>
      </div>
    </>
  )
  const earlier = useMemo(
    () =>
      state.revisions
        .slice(0, -1)
        .reverse()
        .find((v) =>
          v.snapshot.requirements.some(
            (r) =>
              r.id === selected && r.claim !== current?.requirement?.claim && r.evidence.length,
          ),
        ),
    [state, selected, current],
  )
  const previous = earlier?.snapshot.requirements.find((r) => r.id === selected)
  const nodes = (ids: string[]) => ids.map((i) => index.get(i)!)
  const resize = (v: number) => setWidth(Math.max(23, Math.min(49, v)))
  return (
    <div
      className={railOpen ? 'desk withRail' : 'desk'}
      style={{ '--inspector': panel ? width + '%' : '0px' } as React.CSSProperties}
    >
      <header inert={panel && compact}>
        <Wordmark />
        <button
          disabled={saving || busy}
          onClick={async () => {
            if (
              (await local.flush()) ||
              confirm('Latest changes are unsaved. Leave without saving?')
            )
              back()
          }}
        >
          <FolderOpen size={16} />
          Projects
        </button>
        <span className="slash">/</span>
        <strong className="project">{view.project.title}</strong>
        {archive && (
          <button
            className="historic"
            disabled={busy}
            onClick={() => runReply('inspect', '', head.state.version)}
          >
            History v{state.version} · Return to current
          </button>
        )}
        <span className="count" aria-live="polite" aria-atomic="true">
          {view.open_decisions} {view.open_decisions === 1 ? 'decision' : 'decisions'} open
        </span>
        {reviewCount > 0 && <small className="review-count">{reviewCount} awaiting review</small>}
        {demo && <span className="demo">Synthetic demo</span>}
        {local.status === 'Saved locally' || local.status === 'Saving…' ? (
          <small className="savestate">{local.status}</small>
        ) : (
          <button className="saveerror" onClick={local.retry} title={local.status}>
            Unsaved · Retry
          </button>
        )}
        <button
          className="timeline"
          onClick={() => {
            setFull(false)
            setReview(true)
            setPanel(true)
            setFilter(null)
            setTimeline(true)
          }}
        >
          <History size={17} />
          History
        </button>
        <ExportMenu view={view} state={state} backup={backup} />
      </header>
      {local.status !== 'Saved locally' && local.status !== 'Saving…' && (
        <div className="savewarning" role="alert">
          {local.status}
        </div>
      )}
      {railOpen && (
        <nav
          aria-label="Project scope"
          className="scopeRail"
          onKeyDown={(e) => {
            if (e.key === 'Escape') hideRail()
          }}
          onBlur={(e) => {
            if (
              compact &&
              e.relatedTarget &&
              !e.currentTarget.contains(e.relatedTarget) &&
              e.relatedTarget !== railToggle.current
            ) {
              setDrawer(false)
              setFilter(null)
              setPreview(null)
            }
          }}
        >
          <div className="scopeTitle">
            Project scope
            <button title="Hide sidebar" aria-label="Hide sidebar" onClick={hideRail}>
              <PanelLeft size={16} />
            </button>
          </div>
          <div className="summary">
            {groups.map(({ name, rows, icon: Symbol }, i) => (
              <div key={name}>
                <button
                  className="groupHead"
                  aria-expanded={filter === i}
                  onClick={() => {
                    setPreview(null)
                    setFilter(filter === i ? null : i)
                  }}
                >
                  <Symbol size={16} />
                  {name}
                  <strong>{rows.length}</strong>
                  <ChevronDown size={14} />
                </button>
                {filter === i && (
                  <div className="matches">
                    {[...sections].map(([group, entries]) => (
                      <section key={group}>
                        <h3>{group}</h3>
                        {entries.map(({ ids, decision }) => (
                          <div key={decision}>
                            {i === 1 &&
                              (ids.length > 1 ||
                                view.decisions.some(
                                  (other, j) =>
                                    j !== decision && other.requirement_ids[0] === ids[0],
                                )) && <small>{view.decisions[decision].text}</small>}
                            {ids.map((id) => {
                              const node = index.get(id)!
                              return (
                                <button
                                  key={id}
                                  aria-current={id === selected}
                                  onPointerMove={(e) => {
                                    if (e.pointerType === 'mouse') setPreview(id)
                                  }}
                                  onPointerLeave={() => setPreview(null)}
                                  onFocus={() => setPreview(id)}
                                  onBlur={() => setPreview(null)}
                                  onClick={() => {
                                    setPreview(null)
                                    if (compact) {
                                      setDrawer(false)
                                      setFilter(null)
                                    }
                                    show(id)
                                    setReveal((v) => v + 1)
                                  }}
                                >
                                  <svg
                                    width="22"
                                    height="22"
                                    viewBox="-13 -13 26 26"
                                    aria-hidden="true"
                                  >
                                    <Leaf node={node} review={reviewIds.has(id)} />
                                  </svg>
                                  {node.label}
                                </button>
                              )
                            })}
                          </div>
                        ))}
                      </section>
                    ))}
                    {!rows.length && <small>No items in this group</small>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </nav>
      )}
      <div inert={panel && compact} className={full ? 'left reading' : 'left'}>
        {full && (
          <div className="toolbar">
            {tabs}
            {selected && <button onClick={() => show(selected)}>Evidence</button>}
          </div>
        )}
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
        {full ? (
          <div className="paper">{brief}</div>
        ) : (
          <>
            <Tree
              preview={preview}
              reviews={reviewIds}
              matching={matching}
              clear={() => {
                setFilter(null)
                closePanel()
              }}
              manualFold={manualFold}
              setFold={setFold}
              branches={branches}
              alternatives={alternatives}
              setAlternatives={(v) => {
                setAlternatives(v)
                setBranches(new Set())
              }}
              unfold={unfold}
              tabs={tabs}
              reveal={reveal}
              view={view}
              selected={selected}
              onSelect={(id) => {
                setFilter(null)
                if (id === selected && panel && evidence && !review) closePanel()
                else show(id)
              }}
              impacts={
                review && panel
                  ? changes
                      .filter((l) => l.outcome !== 'Rejected')
                      .flatMap((l) => [...l.direct, ...l.potential])
                  : impact
                    ? [...impact.direct, ...impact.indirect].map((e) => e.id)
                    : []
              }
              panel={panel}
              togglePanel={() => setPanel(true)}
            />
            <div className="next">
              {question && (
                <div className="pager">
                  <button
                    aria-label="Previous question"
                    disabled={!step}
                    onClick={() => navigateQuestion(step - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <b>
                    Next decision · {step + 1} of {view.questions.length}
                  </b>
                  <button
                    aria-label="Next question"
                    disabled={step >= view.questions.length - 1}
                    onClick={() => navigateQuestion(step + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
              <span aria-live="polite">
                {pending ? (
                  <strong>Review pending · </strong>
                ) : feedback && !archive ? (
                  <strong>{feedback} · </strong>
                ) : null}
                {complete
                  ? 'All decisions resolved'
                  : (question?.text ??
                    (view.partial
                      ? 'Review the original request first.'
                      : 'No client questions are ready.'))}
              </span>
              {complete && (
                <>
                  <button onClick={() => switchView(true)}>Review brief</button>
                  {!amending && !reply && (
                    <button onClick={() => setAmending(true)}>New client reply</button>
                  )}
                </>
              )}
              {question && (
                <>
                  <button className="why" aria-expanded={why} onClick={() => setWhy(!why)}>
                    Why?
                  </button>
                  {choice && (
                    <button
                      className="explore"
                      disabled={busy || saving || !!archive || pending}
                      onClick={() => {
                        setFilter(null)
                        show(choice.id)
                        expose(choice.id)
                        if (
                          !view.nodes.some(
                            (n) => n.parent_id === choice.id && n.option && !n.outdated,
                          )
                        )
                          void interpret('explore', choice.id, undefined, choice)
                      }}
                    >
                      <Orbit size={16} />
                      Explore options
                    </button>
                  )}
                  <Copy key={question.id} text={question.text} />
                  <Clipboard
                    label="Copy all"
                    text={
                      'Could you clarify the following?\n' +
                      view.questions.map((q, i) => i + 1 + '. ' + q.text).join('\n')
                    }
                  />
                </>
              )}
            </div>
            {why && question && (
              <p className="rationale">
                {question.reason} Question list v{view.version}
              </p>
            )}

            {(!complete || amending || reply) && (
              <div className="reply">
                {archive ? (
                  panel && review ? (
                    <small>Viewing revision {state.version} · Read only</small>
                  ) : (
                    <button disabled={busy} onClick={() => runReply('restore', '', state.version)}>
                      Restore v{state.version} as new
                    </button>
                  )
                ) : (
                  <>
                    <div className="replyfield">
                      <textarea
                        aria-label="Client reply"
                        rows={numbered ? 3 : 1}
                        disabled={busy || saving}
                        maxLength={4000}
                        value={reply}
                        onChange={(e) => setReply(e.target.value)}
                        placeholder="Paste a client reply…"
                        title="Review sends the reply and relevant scope to your configured provider. Redact sensitive text."
                      />
                      {numbered && (
                        <select
                          aria-label="Original question version"
                          value={questionVersion}
                          disabled={busy}
                          onChange={(e) => setQuestionVersion(Number(e.target.value))}
                        >
                          <option value={0}>Which question list?</option>
                          {state.revisions.map((r) => (
                            <option key={r.version} value={r.version}>
                              v{r.version} · {r.event.reason}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      disabled={busy || saving || (!pending && !reply.trim())}
                      onClick={() =>
                        pending ? (setReview(true), setPanel(true)) : runReply('analyse')
                      }
                    >
                      <Icon name="send" />
                      {busy ? 'Working…' : pending ? 'Review changes' : 'Review reply'}
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {panel && (
        <aside
          ref={inspector}
          role={compact ? 'dialog' : undefined}
          aria-modal={compact || undefined}
          aria-label="Project inspector"
        >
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
            <h2>{review ? 'Redline' : full || evidence ? 'Evidence' : 'Project brief'}</h2>
            <button aria-label="Close inspector" onClick={() => setPanel(false)}>
              <Icon name="panel" />
            </button>
          </div>
          <div className="tabs" hidden={full}>
            <button
              aria-pressed={!review && !evidence}
              onClick={() => {
                setReview(false)
                setEvidence(false)
              }}
            >
              Brief
            </button>
            <button
              aria-pressed={!review && evidence}
              onClick={() => {
                setReview(false)
                setEvidence(true)
              }}
            >
              Evidence
            </button>
            <button
              aria-pressed={review}
              onClick={() => {
                setReview(true)
                setTimeline(false)
              }}
            >
              Redline · v{state.version}
            </button>
          </div>
          <div className="scroll" key={String(evidence) + selected + String(review) + view.version}>
            {review ? (
              <RedlinePanel
                timeline={timeline}
                setTimeline={setTimeline}
                state={state}
                live={head.state}
                run={runReply}
                disabled={busy || saving}
                error={replyError}
                meter={usage}
                focus={(id) => {
                  if (index.get(id)?.requirement?.lifecycle === 'Inactive') setAlternatives(true)
                  expose(id)
                }}
              />
            ) : !evidence ? (
              brief
            ) : !current ? (
              <p>Select a leaf in the tree to see its evidence.</p>
            ) : (
              <>
                <section>
                  <h3 className="claim">{current.label}</h3>
                  <div className="status">
                    <svg aria-hidden="true" width="21" height="21" viewBox="-12 -12 24 24">
                      <Leaf node={current} review={reviewIds.has(current.id)} />
                    </svg>
                    {status(current)}
                    {current.requirement?.lifecycle === 'Proposed' ? ' · Proposed' : ''}
                  </div>

                  {current.requirement &&
                    current.requirement.claim.toLowerCase() !== current.label.toLowerCase() && (
                      <p>{current.requirement.claim}</p>
                    )}
                  {current.requirement && (
                    <p>
                      {current.requirement.reconsider && (
                        <strong>Reconsider after upstream change · </strong>
                      )}
                      {current.requirement.origin === 'Freelancer'
                        ? 'Freelancer proposal'
                        : current.requirement.origin === 'AI'
                          ? current.requirement.evidence.some(
                              (e) =>
                                e.quote.trim() === current.requirement!.claim.trim() &&
                                state.revisions
                                  .at(-1)!
                                  .snapshot.sources.some(
                                    (s) => s.id === e.source_id && s.origin === 'Client',
                                  ),
                            )
                            ? 'Client wording · Interpretation unverified'
                            : 'AI interpretation · Unverified'
                          : current.requirement.classification === 'Confirmed'
                            ? 'Confirmed by client'
                            : 'Client wording'}{' '}
                      · {current.requirement.category}
                    </p>
                  )}
                  {current.requirement && current.available && (
                    <button
                      className="jump"
                      onClick={() => {
                        if (full) setPanel(false)
                        else setEvidence(false)
                      }}
                    >
                      Show in brief
                    </button>
                  )}
                  {current.option && (
                    <p>
                      {current.option.origin} · {current.option.impact}
                    </p>
                  )}
                  {current.outdated && <p>Potentially outdated · Revisit the parent decision.</p>}
                  {current.option && owner && (
                    <button className="jump" onClick={() => show(owner.id)}>
                      Compare interpretations
                    </button>
                  )}
                </section>
                <details className="proof">
                  <summary>
                    {current.option
                      ? current.option.lifecycle === 'Active'
                        ? 'Client selection'
                        : 'Parent wording · Proposal unconfirmed'
                      : 'Source evidence'}
                  </summary>
                  {owner?.requirement?.evidence.length ? (
                    owner.requirement.evidence.map((ref, i) => (
                      <div key={i}>
                        <blockquote>{ref.quote}</blockquote>
                        <details>
                          <summary>Source details</summary>
                          <small>
                            {
                              state.revisions
                                .at(-1)!
                                .snapshot.sources.find((s) => s.id === ref.source_id)?.origin
                            }{' '}
                            message · Revision{' '}
                            {
                              state.revisions.find((r) =>
                                r.snapshot.sources.some((s) => s.id === ref.source_id),
                              )?.version
                            }{' '}
                            · Characters {ref.start}–{ref.end}
                          </small>
                        </details>
                      </div>
                    ))
                  ) : (
                    <p>No supporting quotation recorded.</p>
                  )}
                </details>
                {current.requirement && (
                  <Split
                    key={current.id + ':' + view.version}
                    parent={current}
                    view={view}
                    busy={busy || saving || !!archive || pending}
                    run={interpret}
                    error={splitError}
                    meter={meters[current.id]}
                    reveal={() => expose(current.id)}
                  />
                )}
                <details className="proof">
                  <summary>Message history</summary>
                  {previous && (
                    <details className="history">
                      <summary>Earlier evidence · Revision {earlier?.version}</summary>
                      <p>{previous.claim}</p>
                      {previous.evidence.map((e, i) => (
                        <blockquote key={i}>{e.quote}</blockquote>
                      ))}
                    </details>
                  )}
                  {state.revisions.at(-1)!.snapshot.sources.map((source) => (
                    <details className="history" key={source.id}>
                      <summary>
                        Full message · {source.origin} · v
                        {
                          state.revisions.find((r) =>
                            r.snapshot.sources.some((s) => s.id === source.id),
                          )?.version
                        }
                      </summary>
                      <p>{source.text}</p>
                    </details>
                  ))}
                </details>
                <details className="proof">
                  <summary>Relationships</summary>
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
                </details>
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
                        const request = ++rippleRequest.current
                        setLoading(true)
                        setErr('')
                        try {
                          const next = await get<Ripple>('/scope/ripple', {
                            state,
                            changed_id: selected,
                          })
                          if (request === rippleRequest.current && next.changed_id === selected)
                            setRipple(next)
                        } catch (e) {
                          if (request === rippleRequest.current) setErr(message(e))
                        } finally {
                          if (request === rippleRequest.current) setLoading(false)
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
  const [result, setResult] = useState<Session | null>(null)
  const [recovering, setRecovering] = useState(location.hash.startsWith('#project/'))
  const [library, setLibrary] = useState(location.hash === '#projects')
  function enter(session: Session) {
    history.replaceState(null, '', '#project/' + encodeURIComponent(session.state.project.id))
    setDemo(session.row?.backup.demo ?? false)
    setResult(session)
  }
  function home(projects: boolean) {
    history.replaceState(null, '', projects ? '#projects' : location.pathname)
    setResult(null)
    setLibrary(projects)
    setText('')
    setProject('')
    setErr('')
  }
  const [loading, setLoading] = useState(false)
  const [demo, setDemo] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!location.hash.startsWith('#project/')) return
    setLoading(true)
    void (async () => {
      try {
        const row = await read(decodeURIComponent(location.hash.slice(9)))
        if (!row) throw Error('This project is no longer saved locally.')
        enter(await load(row))
      } catch (e) {
        setErr(message(e))
      } finally {
        setLoading(false)
        setRecovering(false)
      }
    })()
  }, [])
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
      let session: Session = { state: data.state, workspace: view }
      const duplicateDemo = sample && (await read(data.state.project.id).catch(() => undefined))
      if (duplicateDemo || (!sample && !project.trim())) {
        const label =
          view.deliverables[0]?.claim ??
          view.nodes.find((n) => n.requirement?.classification === 'Confirmed')?.label ??
          'Untitled project'
        const title = sample
          ? data.state.project.title
          : Array.from((label.charAt(0).toUpperCase() + label.slice(1)).trim())
              .slice(0, 80)
              .join('')
        const meta = {
          id: sample ? 'project:' + crypto.randomUUID() : data.state.project.id,
          title,
        }
        const root = view.root_id
        session = {
          state: { ...data.state, project: meta },
          workspace: {
            ...view,
            root_id: meta.id,
            project: meta,
            nodes: view.nodes.map((n) =>
              n.id === root
                ? { ...n, id: meta.id, label: title }
                : n.parent_id === root
                  ? { ...n, parent_id: meta.id }
                  : n,
            ),
          },
        }
      }
      enter(session)
      setDemo(!!sample)
    } catch (e) {
      setErr(message(e))
    } finally {
      setLoading(false)
    }
  }
  if (recovering)
    return (
      <main className="library">
        <p role="status">Reopening local project…</p>
      </main>
    )
  if (result) return <Desk data={result} demo={demo} back={() => home(true)} />
  return (
    <div className="start">
      <header>
        <Wordmark />
        {!library && (
          <button disabled={loading} onClick={() => home(true)}>
            <FolderOpen size={16} />
            Projects
          </button>
        )}
      </header>
      {library ? (
        <Projects start={() => home(false)} enter={enter} />
      ) : (
        <form
          aria-busy={loading}
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim()) void run()
          }}
        >
          <h1>
            Clarity before <span>commitment.</span>
          </h1>
          <p>Turn a client message into a living project brief.</p>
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
          <label>
            Project name <small>Optional</small>
            <input
              disabled={loading}
              value={project}
              onChange={(e) => setProject(e.target.value)}
              maxLength={80}
              placeholder="Leave blank to name it from the request"
            />
          </label>
          <div className="submit">
            <small>
              Sent to the configured AI provider.
              <br />
              Remove sensitive details first.
            </small>
            <button className="primary" disabled={!text.trim() || loading}>
              {loading && !demo ? 'Analysing…' : 'Analyse request'}
              <Icon name="arrow" />
            </button>
          </div>
          {loading && (
            <p role="status">
              {demo ? 'Loading synthetic demo…' : 'Checking the request and its evidence…'}
            </p>
          )}
          {err && <p role="alert">{err}</p>}
          <p className="privacy">
            Saved locally without encryption. Back up projects before clearing browser data.
          </p>
          <div className="samples">
            <span>Synthetic demos</span>
            {sampleNames.map((s, i) => (
              <button key={s} type="button" disabled={loading} onClick={() => run(s)}>
                {i ? 'Crowded tree' : 'Willow Bakery'}
              </button>
            ))}
          </div>
        </form>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
