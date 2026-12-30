import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Workspace, TreeNode } from './domain.generated'
import { initialFold, indexTree, layout, status } from './layout'

export function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    fit: 'M3 9V4H9 M15 4H21V9 M21 15V20H15 M9 20H3V15',
    panel: 'M3 4H21V20H3Z M14 4V20',
    copy: 'M8 8H20V21H8Z M4 16H3V3H15V4',
    tree: 'M12 22V3 M12 17Q12 10 4 10 M12 13Q12 6 20 6 M12 20Q12 15 19 15',
    reset: 'M4 5V11H10 M4 11A8 8 0 1 1 6 18',
    arrow: 'M4 12H20 M14 6L20 12L14 18',
    plus: 'M5 12H19 M12 5V19',
    minus: 'M5 12H19',
    close: 'M6 6L18 18 M6 18L18 6',
    back: 'M20 12H4 M10 6L4 12L10 18',
    down: 'M5 9L12 16L19 9',
    check: 'M4 12L10 18L20 6',
    send: 'M3 4L21 12L3 20L6 12Z M6 12H21',
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}

const symbols: Record<string, string> = {
  Conditional: '◇',
  Confirmed: '✓',
  Unclear: '?',
  Conflict: '!',
  Inactive: '−',
  Proposed: '+',
  Missing: '○',
  Category: '',
  'Selected option': '✓',
}
export function Leaf({ node, side = 1 }: { node: TreeNode; side?: number }) {
  const st = status(node)
  return (
    <g className={'leaf ' + st + (node.option?.preferred && !node.outdated ? ' preferred' : '')}>
      <path
        transform={'scale(' + side + ' 1) rotate(' + (node.option ? 14 : -6) + ')'}
        d="M-8 0 A8 8 0 1 0 8 0 A8 8 0 1 0 -8 0"
      />
      <text y="3.4" textAnchor="middle">
        {node.option?.preferred && !node.outdated
          ? '★'
          : node.requirement?.origin === 'Freelancer' && node.requirement.lifecycle === 'Proposed'
            ? '+'
            : symbols[st]}
      </text>
    </g>
  )
}

type Camera = { x: number; y: number; k: number }
const limit = (k: number) => Math.max(0.35, Math.min(2.6, k))
const ctx = document.createElement('canvas').getContext('2d')!
ctx.font = '400 14px "Inter Variable", Arial'
// Limit text metrics to the current project, including during resize.
function metrics() {
  const cache = new Map<string, number>()
  return (s: string) => {
    const found = cache.get(s)
    if (found !== undefined) return found
    const width = ctx.measureText(s).width * 1.08
    if (cache.size >= 2048) cache.clear()
    cache.set(s, width)
    return width
  }
}
type Props = {
  matching: string[] | null
  clear: () => void
  manualFold: Set<string> | null
  setFold: React.Dispatch<React.SetStateAction<Set<string> | null>>
  branches: ReadonlySet<string>
  alternatives: boolean
  setAlternatives: (v: boolean) => void
  unfold: string | null
  tabs: React.ReactNode
  reveal: number
  view: Workspace
  selected: string | null
  onSelect: (id: string) => void
  impacts: string[]
  panel: boolean
  togglePanel: () => void
}
export function Tree({
  matching,
  clear,
  manualFold,
  setFold,
  branches,
  alternatives,
  setAlternatives,
  unfold,
  tabs,
  reveal,
  view,
  selected,
  onSelect,
  impacts,
  panel,
  togglePanel,
}: Props) {
  const measure = useMemo(metrics, [view.project.id])
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 550 })

  const [camera, setCamera] = useState<Camera | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  useEffect(() => {
    setHover(null)
  }, [view])
  const dragged = useRef(false)
  const drag = useRef<{ x: number; y: number; start: Camera } | null>(null)
  const index = useMemo(() => indexTree(view), [view])
  useLayoutEffect(() => {
    const el = box.current!
    let frame = 0
    const resize = () => {
      // Camera and geometry must refit in the same paint, even mid-lift.
      el.classList.add('refitting')
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => el.classList.remove('refitting'))
      })
      setCamera(null)
      setSize({
        w: Math.max(260, el.clientWidth),
        h: Math.max(100, el.clientHeight - (el.clientWidth < 600 ? 48 : 22)),
      })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])
  // Fold the deepest populated level first if the initial view would be unreadable.
  const { scene, fold } = useMemo(() => {
    const fold = manualFold ?? initialFold(view, size.w < 580)
    const arrange = () => layout(view, size.w, size.h, measure, fold, alternatives, branches)
    let scene = arrange()
    const readable = size.w < 580 ? 0.8 : 0.71
    while (
      !manualFold &&
      (scene.width * readable > size.w - 12 || scene.height * readable > size.h - 16)
    ) {
      const branches = scene.nodes.filter((p) => p.branch && !fold.has(p.node.id))
      if (!branches.length) break
      const deepest = Math.max(...branches.map((p) => p.depth))
      // Keep as much of the crown visible as possible when the request opens.
      const branch = branches.filter((p) => p.depth === deepest).at(-1)!
      fold.add(branch.node.id)
      scene = arrange()
    }
    return { scene, fold }
  }, [view, size, manualFold, alternatives, branches])
  const fit = Math.min(1.14, (size.w - 12) / scene.width, (size.h - 16) / scene.height)
  const home = (k: number) => ({
    x: size.w / 2 + (scene.left - scene.width / 2) * k,
    y: size.h - 39 * k - 5,
    k,
  })
  const cam = camera ?? home(fit)
  const revealed = useRef(-1)
  useLayoutEffect(() => {
    if (!selected || !reveal || revealed.current === reveal) return
    if (unfold === selected && fold.has(selected)) {
      const next = new Set(fold)
      next.delete(selected)
      setFold(next)
      return
    }
    const p = scene.nodes.find((n) => n.node.id === selected)
    if (!p) {
      const next = new Set(fold)
      let ancestor = index.get(selected)?.parent_id
      while (ancestor) {
        next.delete(ancestor)
        if (index.get(ancestor)?.option) setAlternatives(true)
        ancestor = index.get(ancestor)?.parent_id
      }
      if (next.size !== fold.size) setFold(next)
      return
    }
    revealed.current = reveal
    setCamera(null)
  }, [selected, reveal, scene, index, fold, fit, size, unfold, setAlternatives])
  const zoom = (factor: number, x = size.w / 2, y = size.h / 2) => {
    const k = limit(cam.k * factor)
    setCamera({ x: x - ((x - cam.x) * k) / cam.k, y: y - ((y - cam.y) * k) / cam.k, k })
  }
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      zoom(
        Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.003),
        e.clientX - rect.left,
        e.clientY - rect.top,
      )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })
  function toggle(id: string) {
    setFold((old) => {
      const next = new Set(old ?? fold)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setCamera(null)
  }
  const ancestors = (ids: string[]) => {
    const path = new Set<string>()
    for (const id of ids) {
      let cursor: string | null = id
      while (cursor && !path.has(cursor)) {
        path.add(cursor)
        cursor = index.get(cursor)?.parent_id ?? null
      }
    }
    return path
  }
  const active = ancestors(hover ? [hover] : [])
  const filtered = ancestors(matching ?? [])
  const chosen = ancestors(selected ? [selected] : [])
  const lift = (id?: string | null) => (id === selected && id ? -11 : id === hover && id ? -7 : 0)
  const dim = !!matching || !!active.size || !!chosen.size
  const highlight = (id: string) =>
    active.has(id) ||
    chosen.has(id) ||
    filtered.has(id) ||
    impacts.includes(id) ||
    (index.get(id)?.parent_id === selected && !!index.get(id)?.option)
  const pan = (dx: number, dy: number) => setCamera({ ...cam, x: cam.x + dx, y: cam.y + dy })
  return (
    <>
      <div className="toolbar">
        {tabs}
        <label>
          <input
            type="checkbox"
            checked={alternatives}
            onChange={(e) => {
              setAlternatives(e.target.checked)
              setCamera(null)
            }}
          />
          <span className="switch" />
          Show alternatives
        </label>
        <button
          className="fit"
          aria-label="Fit to view"
          title="Fit to view"
          onClick={() => setCamera(home(fit))}
        >
          <Icon name="fit" />
          <span>Fit to view</span>
        </button>
        {!panel && (
          <button onClick={togglePanel} aria-label="Open inspector">
            <Icon name="panel" />
          </button>
        )}
      </div>
      <div className="canvas" ref={box}>
        <svg
          className="map"
          onClick={(e) => {
            if (!(e.target as Element).closest('[role=button]')) clear()
          }}
          tabIndex={0}
          aria-label="Scope tree. Tab to a leaf, use arrows to move between leaves and Enter to inspect. On the canvas, arrows pan, plus and minus zoom, Home fits the tree."
          role="group"
          onKeyDown={(e) => {
            if (e.key === 'Escape') clear()
            const moves: Record<string, [number, number]> = {
              ArrowLeft: [50, 0],
              ArrowRight: [-50, 0],
              ArrowUp: [0, 50],
              ArrowDown: [0, -50],
            }
            const target = e.target as SVGElement
            if (moves[e.key] && target !== e.currentTarget) {
              const buttons = Array.from(
                e.currentTarget.querySelectorAll<SVGGElement>('.sprig > [aria-pressed]'),
              )
              const node = target.closest('.sprig')?.querySelector<SVGGElement>('[aria-pressed]')
              if (!node) return
              const at = buttons.indexOf(node)
              const source = scene.nodes[at]
              const [mx, my] = moves[e.key]
              let nearest = Infinity
              let next = at
              scene.nodes.forEach((p, i) => {
                const dx = p.x - source.x,
                  dy = p.y - source.y
                if (mx * dx + my * dy >= 0) return
                const score = Math.hypot(dx, dy) + Math.abs(mx ? dy : dx) * 1.5
                if (score < nearest) {
                  nearest = score
                  next = i
                }
              })
              buttons[next]?.focus()
            } else if (moves[e.key]) pan(...moves[e.key])
            else if (['+', '='].includes(e.key)) zoom(1.2)
            else if (e.key === '-') zoom(1 / 1.2)
            else if (e.key === 'Home') setCamera(home(fit))
            else return
            e.preventDefault()
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return
            dragged.current = false
            if (!(e.target as Element).closest('[role=button]'))
              e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, start: cam }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d || !e.isPrimary || !(e.buttons & 1)) return
            if (!dragged.current && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
            dragged.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            setCamera({
              ...d.start,
              x: d.start.x + e.clientX - d.x,
              y: d.start.y + e.clientY - d.y,
            })
          }}
          onClickCapture={(e) => {
            if (dragged.current && e.detail) e.stopPropagation()
          }}
          onPointerCancel={() => (drag.current = null)}
          onLostPointerCapture={(e) => {
            if (e.target === e.currentTarget) drag.current = null
          }}
          onPointerUp={() => (drag.current = null)}
        >
          <g transform={'translate(' + cam.x + ' ' + cam.y + ') scale(' + cam.k + ')'}>
            {scene.nodes.length > 0 && (
              <path
                d={scene.trunk}
                className={active.size || chosen.size || filtered.size ? 'trunk lit' : 'trunk'}
              />
            )}
            {scene.nodes.map((p) => (
              <path
                key={p.node.id}
                d={p.curve(lift(p.node.parent_id), lift(p.node.id))}
                className={
                  'limb ' +
                  (impacts.includes(p.node.id) ? 'pulse ' : '') +
                  (highlight(p.node.id) ? 'hot' : dim ? 'quiet' : '') +
                  (status(p.node) === 'Inactive' ? ' inactive' : '')
                }
                strokeWidth={p.depth === 1 ? 1.65 : 1.15}
              />
            ))}
            {scene.nodes.map((p) => {
              const n = p.node,
                id = n.id,
                st = status(n)
              const expand = fold.has(id)
              const action = (e: React.KeyboardEvent, fn: () => void) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  fn()
                }
              }
              const offset = p.side * (p.textWidth + 31)
              return (
                <g
                  key={id}
                  style={{ transform: 'translate(' + p.x + 'px,' + (p.y + lift(id)) + 'px)' }}
                  className={
                    'sprig ' +
                    (n.requirement &&
                    n.available &&
                    n.requirement.classification !== 'Confirmed' &&
                    !view.decisions.some((d) => d.requirement_ids.includes(id))
                      ? 'unverified '
                      : '') +
                    (selected === id ? 'picked ' : '') +
                    ((matching ? matching.includes(id) || active.has(id) : highlight(id))
                      ? 'emphasis'
                      : dim
                        ? 'faint'
                        : '')
                  }
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHover(id)
                  }}
                  onPointerLeave={() => setHover(null)}
                >
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={
                      n.label +
                      ', ' +
                      st +
                      (n.requirement?.lifecycle === 'Proposed' ? ', proposed' : '') +
                      (n.option?.preferred && !n.outdated ? ', preferred' : '') +
                      (n.outdated ? ', potentially outdated' : '')
                    }
                    aria-description={
                      n.option
                        ? n.option.origin + ' interpretation. ' + n.option.lifecycle
                        : n.requirement
                          ? n.requirement.origin +
                            ' · ' +
                            n.requirement.category +
                            ' · ' +
                            n.requirement.review
                          : 'Project area'
                    }
                    aria-pressed={selected === id}
                    onFocus={() => {
                      const x = cam.x + p.x * cam.k,
                        y = cam.y + p.y * cam.k
                      if (
                        x < 20 ||
                        x > size.w - 20 ||
                        y < 20 ||
                        y > size.h - 12 ||
                        x + p.side * p.w * cam.k > size.w ||
                        x + p.side * p.w * cam.k < 0
                      )
                        setCamera({
                          ...cam,
                          x: size.w / 2 - (p.x + (p.side * p.w) / 2) * cam.k,
                          y: size.h / 2 - p.y * cam.k,
                        })
                    }}
                    onKeyDown={(e) => action(e, () => onSelect(id))}
                    onClick={() => onSelect(id)}
                  >
                    <title>{n.label + ' · ' + st}</title>
                    <rect
                      x={p.side === 1 ? -15 : -p.textWidth - 17}
                      y="-16"
                      width={p.textWidth + 32}
                      height={32 - lift(id)}
                      fill="transparent"
                    />
                    <circle className="ring" r="14" />
                    <Leaf node={n} side={p.side} />
                    <text
                      className="label"
                      textAnchor={p.side === 1 ? 'start' : 'end'}
                      x={p.side * 14}
                      y="4.5"
                    >
                      {p.label}
                    </text>
                  </g>
                  {p.branch && (
                    <g
                      role="button"
                      tabIndex={0}
                      aria-expanded={!expand}
                      aria-label={(expand ? 'Expand ' : 'Collapse ') + n.label}
                      transform={'translate(' + offset + ' 0)'}
                      onClick={() => toggle(id)}
                      onKeyDown={(e) => action(e, () => toggle(id))}
                    >
                      <circle r="15" fill="transparent" />
                      <circle className="bud" r="9" />
                      <text textAnchor="middle" y="4" className="budtext">
                        {expand ? '+' : '−'}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
            <text textAnchor="middle" y="25" className="root-label">
              {scene.title}
            </text>
          </g>
        </svg>
        {!scene.nodes.length && (
          <p className="empty">No scope items to display. Try a more specific request.</p>
        )}
        <div className="zoom">
          <button title="Reset view" aria-label="Reset view" onClick={() => setCamera(null)}>
            <Icon name="reset" />
          </button>
          <button aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}>
            <Icon name="minus" />
          </button>
          <output>{Math.round(cam.k * 100)}%</output>
          <button aria-label="Zoom in" onClick={() => zoom(1.2)}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
    </>
  )
}
