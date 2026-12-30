import type { TreeNode, Workspace } from './domain.generated'

export type Measure = (text: string) => number
export type Point = { x: number; y: number }
export type Box = Point & { w: number; h: number }
export type Placed = Box & {
  node: TreeNode
  side: number
  label: string
  textWidth: number
  path: string
  curve: (from: number, to: number) => string
  branch: boolean
  depth: number
}
export type Layout = {
  nodes: Placed[]
  width: number
  left: number
  height: number
  trunk: string
  root: TreeNode
  titleX?: number
  title: string
}

export function status(n: TreeNode) {
  if (n.option) return n.option.lifecycle === 'Active' ? 'Selected option' : n.option.lifecycle
  if (!n.requirement) return n.kind
  if (n.requirement.lifecycle === 'Inactive') return 'Inactive'
  if (!n.available) return 'Conditional'
  if (n.requirement.lifecycle === 'Proposed' && n.requirement.classification === 'Confirmed')
    return 'Proposed'
  return n.requirement.classification
}

export function indexTree(w: Workspace) {
  if (!w || !Array.isArray(w.nodes) || !w.nodes.length) throw Error('Missing project root.')
  const index = new Map<string, TreeNode>(w.nodes.map((n) => [n.id, n]))
  const root = index.get(w.root_id)
  if (!root || root.kind !== 'Project' || root.parent_id !== null || index.size !== w.nodes.length)
    throw Error('Invalid tree root.')
  const seen = new Set<string>()
  const stack = [root]
  while (stack.length) {
    const n = stack.pop()!
    if (
      seen.has(n.id) ||
      !n.label?.trim() ||
      !Array.isArray(n.child_ids) ||
      (n.kind === 'Requirement' && n.requirement?.id !== n.id) ||
      (n.kind === 'Alternative' && n.option?.id !== n.id)
    )
      throw Error('Invalid scope node.')
    seen.add(n.id)
    for (const id of n.child_ids) {
      const child = index.get(id)
      if (!child || child.parent_id !== n.id) throw Error('Broken scope branch.')
      stack.push(child)
    }
  }
  if (seen.size !== index.size) throw Error('Disconnected scope branch.')
  return index
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export function shorten(text: string, max: number, measure: Measure) {
  const label = text.replace(/\s+/gu, ' ').trim()
  if (measure(label) <= max) return label
  let part = ''
  for (const { segment } of segmenter.segment(label)) {
    if (measure(part + segment + '…') > max) break
    part += segment
  }
  return part.trimEnd() + '…'
}

export function collapseAll(w: Workspace) {
  return new Set(w.nodes.filter((n) => n.id !== w.root_id && n.child_ids.length).map((n) => n.id))
}

// Each crown owns a vertical interval. Descendants occupy disjoint subintervals
// beyond the parent's measured label. All coordinates are local to the trunk base.
export function layout(
  w: Workspace,
  width: number,
  height: number,
  measure: Measure,
  collapsed: ReadonlySet<string>,
  alternatives: boolean,
  revealed: ReadonlySet<string> = new Set(),
): Layout {
  const index = indexTree(w)
  const root = index.get(w.root_id)!
  const narrow = width < 580
  const labelMax = narrow ? Math.max(76, Math.min(235, width - 160)) : Math.min(245, width * 0.34)
  function visible(id: string) {
    const n = index.get(id)!
    return (
      alternatives ||
      (n.option && n.parent_id && revealed.has(n.parent_id)) ||
      (n.option ? n.option.lifecycle === 'Active' : n.requirement?.lifecycle !== 'Inactive')
    )
  }
  function plan(id: string): Plan {
    const n = index.get(id)!
    const label = shorten(n.label, labelMax, measure)
    const ids = n.child_ids.filter(visible)
    const children = collapsed.has(id) ? [] : ids.map(plan)
    const textWidth = Math.ceil(measure(label))
    const span = 24 + textWidth + (ids.length ? 26 : 0)
    const units = children.length ? children.reduce((sum, c) => sum + c.units, 0) + 0.48 : 1
    const reach = span + (children.length ? Math.max(...children.map((c) => c.reach)) + 39 : 0)
    return { n, label, textWidth, span, units, reach, children, branch: ids.length > 0 }
  }
  type Plan = {
    n: TreeNode
    label: string
    textWidth: number
    span: number
    units: number
    reach: number
    children: Plan[]
    branch: boolean
  }
  const main = root.child_ids.filter(visible).map(plan)
  const wings: Plan[][] = [[], []]
  const weights = [0, 0]
  // Reserve sides from the underlying scope. Opening proposals only changes spacing.
  function weight(node: TreeNode): number {
    const children = node.child_ids.map((id) => index.get(id)!).filter((n) => !n.option)
    return children.length ? children.reduce((sum, n) => sum + weight(n), 0) + 0.48 : 1
  }
  const reserved = [0, 0]
  for (const p of main) {
    const side = reserved[1] <= reserved[0] ? 1 : 0
    reserved[side] += weight(p.n)
    wings[side].push(p)
    weights[side] += p.units
  }
  const nodes: Placed[] = []
  // Narrow canvases use one rising stem with sub-branches indented by depth.
  // Each label has its own row, so long chains don't force a landscape layout.
  if (width < 650) {
    let row = 0,
      right = width - 38
    const placeRow = (p: Plan, parent: Point, depth: number) => {
      const x = depth === 1 ? 54 : parent.x + 35,
        y = -46 - row++ * 40
      const curve = (from: number, to: number) =>
        `M${parent.x} ${parent.y + from} C${parent.x} ${y + 12 + from} ${x - 25} ${y - 14 + to} ${x} ${y + to}`
      nodes.push({
        node: p.n,
        x,
        y,
        depth,
        side: 1,
        curve,
        path: curve(0, 0),
        label: p.label,
        textWidth: p.textWidth,
        w: p.span,
        h: 32,
        branch: p.branch,
      })
      right = Math.max(right, x + p.span + 12)
      for (const child of p.children) placeRow(child, { x, y }, depth + 1)
    }
    for (const plan of main) placeRow(plan, { x: 0, y: -22 }, 1)
    return {
      nodes,
      root,
      left: 20,
      width: right + 20,
      height: row * 40 + 85,
      trunk: 'M-2 0 L-1 -23 H1 L2 0Z',
      titleX: (right - 20) / 2,
      title: shorten(root.label, width * 0.74, (s) => measure(s) * 1.3),
    }
  }
  const base = Math.min(132, Math.max(60, height * 0.18))
  const crown = Math.max(height * (narrow ? 0.7 : 0.765), Math.max(...weights) * 39)
  const bounds = [width * 0.3, width * 0.3]
  let top = -base
  const maxReach = Math.max(0, ...main.map((m) => m.reach))
  const space = Math.max(narrow ? 22 : 52, width / 2 - maxReach - 30)
  const startX = Math.min(width * 0.26, Math.max(width * 0.15, space))
  const stem = Math.min(14, width * 0.018)
  const trunk = `M-2.8 0 C-2 ${-base * 0.45} ${-stem * 0.25 - 1.2} ${-base * 0.75} -1 ${-base} Q0 ${-base - 1.4} 1 ${-base} C${1.2 - stem * 0.25} ${-base * 0.75} 2 ${-base * 0.45} 2.8 0 Q0 1.6 -2.8 0Z`
  function place(
    p: Plan,
    side: number,
    x: number,
    y0: number,
    band: number,
    parent: Point,
    depth: number,
  ) {
    const y = y0 + band * (p.children.length ? 0.68 : 0.42)
    const end = side * x
    const dx = end - parent.x,
      dy = y - parent.y
    // Parent and tip offsets share the same easing as the label anchors.
    const curve = (from: number, to: number) => {
      const rise =
        depth === 1 ? Math.min(86, Math.abs(dx) * 0.35) : Math.min(24, Math.abs(dx) * 0.4)
      const shoulder = parent.y + dy * (depth === 1 ? 0.83 : 0.36)
      return `M${parent.x} ${parent.y + from} C${parent.x + dx * 0.08} ${shoulder + from} ${end - dx * 0.42} ${y - rise + to} ${end} ${y + to}`
    }
    const path = curve(0, 0)
    nodes.push({
      curve,
      x: end,
      y,
      w: p.span,
      h: 32,
      label: p.label,
      textWidth: p.textWidth,
      node: p.n,
      path,
      side,
      branch: p.branch,
      depth,
    })
    const wing = side === 1 ? 1 : 0
    bounds[wing] = Math.max(bounds[wing], x + p.span + 14)
    top = Math.min(top, y - (depth === 1 ? 55 : 32))
    let cursor = y0
    const row = band / p.units
    p.children.forEach((c, i) => {
      const distance = 27 + Math.min(18, space * 0.1) + (i % 2) * 9
      place(
        c,
        side,
        x + p.span + distance,
        cursor,
        c.units * row,
        { x: side * (x + p.span - 13), y },
        depth + 1,
      )
      cursor += row * c.units
    })
  }
  wings.forEach((items, i) => {
    if (!items.length) return
    const side = i === 0 ? -1 : 1
    const row = crown / Math.max(1.45, weights[i])
    let cursor = -base - crown + (i === 0 ? 18 : 0)
    items.forEach((p, j) => {
      const band = row * p.units
      const spread =
        items.length === 1 ? 0.76 : 0.57 + 0.43 * Math.sin((j / (items.length - 1)) * 1.9)
      const x = Math.min(startX * spread, Math.max(narrow ? 28 : 96, width / 2 - p.reach - 24))
      place(p, side, x, cursor, band, { x: 0, y: -base + 1 + (j * base * 0.33) / items.length }, 1)
      cursor += band
    })
  })
  return {
    nodes,
    width: bounds[0] + bounds[1],
    left: bounds[0],
    height: 48 - top,
    trunk,
    root,
    title: shorten(root.label, Math.min(310, width * 0.76), (s) => measure(s) * 1.24),
  }
}
