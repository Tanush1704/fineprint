import type { TreeNode } from './domain.generated'
import { status } from './layout'
import { Leaf as LeafIcon } from 'lucide-react'

const shapes = {
  Confirmed: 'M-9 7 Q-12 -9 10 -9 Q11 10 -9 7Z',
  Unclear: 'M-9 7 Q-12 -9 10 -9 Q11 10 -9 7Z',
  Missing: 'M0 9 Q-14 2 0 -10 Q14 2 0 9Z',
  'Needs review': 'M-9 7 Q-12 -9 10 -9 Q11 10 -9 7Z',
  Conflict: 'M-9 7 Q-12 -9 10 -9 L2 0 L7 -1 Q4 9 -9 7Z',
  Proposal: 'M0 9 Q-12 4 -7 -6 L0 -2 L7 -6 Q12 4 0 9Z',
  Inactive: 'M-9 0 Q0 -10 10 3 Q-1 11 -9 0Z',
  Junction: 'M-9 0 Q0 0 6 -8 M-2 -1 Q0 3 7 6',
  Conditional: 'M0 -9 L8 0 L0 9 L-8 0Z',
}
type Kind = keyof typeof shapes
function Mark({ kind, side = 1 }: { kind: Kind; side?: number }) {
  return (
    <g className="ending" data-kind={kind} transform={'scale(' + side + ' 1)'} aria-hidden="true">
      <path d={shapes[kind]} />
      {kind === 'Confirmed' && <path className="vein" d="M-9 7 Q-3 0 4 -4" />}
      {kind === 'Needs review' && <circle r="2.2" />}
      {kind === 'Conflict' && <path d="M10 -3 L5 5 L11 1Z" />}
      {kind === 'Inactive' && <path d="M-5 1 H5" />}
    </g>
  )
}

export function Leaf({
  node,
  side = 1,
  review = false,
}: {
  node: TreeNode
  side?: number
  review?: boolean
}) {
  const st = status(node)
  const kind: Kind =
    st === 'Inactive'
      ? 'Inactive'
      : st === 'Conflict'
        ? 'Conflict'
        : review
          ? 'Needs review'
          : st === 'Selected option'
            ? 'Confirmed'
            : st === 'Proposed'
              ? 'Proposal'
              : st === 'Confirmed' || st === 'Unclear' || st === 'Missing' || st === 'Conditional'
                ? st
                : 'Junction'
  return (
    <g className={'leaf ' + st + (node.option?.preferred && !node.outdated ? ' preferred' : '')}>
      <Mark kind={kind} side={side} />
      {node.option?.preferred && !node.outdated && (
        <text y="-10" textAnchor="middle">
          ★
        </text>
      )}
    </g>
  )
}

export function Legend() {
  return (
    <details
      className="keymap"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
      }}
    >
      <summary aria-label="Node legend" title="Node legend">
        <LeafIcon size={16} />
      </summary>
      <div>
        {(Object.keys(shapes) as Kind[]).map((kind) => (
          <span key={kind}>
            <svg width="24" height="24" viewBox="-12 -12 24 24">
              <Mark kind={kind} />
            </svg>
            {kind === 'Junction' ? 'Project area' : kind === 'Proposal' ? 'Proposed option' : kind}
          </span>
        ))}
      </div>
    </details>
  )
}
