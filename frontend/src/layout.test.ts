import { expect, test } from 'vitest'
import generated from '../../shared/synthetic-workspace.json'
import type { Workspace, TreeNode } from './domain.generated'
import { layout, initialFold, indexTree, shorten, status } from './layout'
const view = generated.workspace as Workspace
const root = indexTree(view).get(view.root_id)!
const item = view.nodes.find((n) => n.requirement?.classification === 'Confirmed')!
const measure = (s: string) => Array.from(s).length * 8
function tree(count: number, chain = false): Workspace {
  const ids = Array.from({ length: count }, (_, i) => 'n' + i)
  const nodes: TreeNode[] = ids.map((id, i) => ({
    ...item,
    id,
    label: '東京 🌿 مرحبا नमस्ते '.repeat(4),
    requirement: { ...item.requirement!, id },
    parent_id: chain && i ? ids[i - 1] : root.id,
    child_ids: chain ? ids.slice(i + 1, i + 2) : [],
  }))
  return { ...view, nodes: [{ ...root, child_ids: chain ? ids.slice(0, 1) : ids }, ...nodes] }
}
test('empty, single, invalid', () => {
  expect(layout(tree(0), 400, 400, measure, new Set(), false).nodes).toHaveLength(0)
  const single = layout(tree(1), 400, 400, measure, new Set(), false)
  expect(single.nodes).toHaveLength(1)
  expect(status(single.nodes[0].node)).toBe('Confirmed')
  expect(() => indexTree({ ...view, nodes: [] })).toThrow()
  expect(() => indexTree({ ...view, nodes: [root] })).toThrow()
})
test('grapheme boundaries', () => expect(shorten('👩🏽‍💻👩🏽‍💻', 40, measure)).toBe('👩🏽‍💻…'))
test.each([tree(30, true), tree(100), view])('disjoint labels and immutable projection', (w) => {
  const before = JSON.stringify(w)
  for (const width of [360, 960]) {
    for (const fold of [initialFold(w, width < 580), new Set<string>()]) {
      for (const alternatives of [true, false]) {
        const scene = layout(w, width, 500, measure, fold, alternatives)
        const boxes = scene.nodes.map((p) => ({
          left: p.x - (p.side < 0 ? p.w : 12),
          right: p.x + (p.side > 0 ? p.w : 12),
          y: p.y,
        }))
        const collision = boxes.some((a, i) =>
          boxes
            .slice(i + 1)
            .some((b) => a.left < b.right && a.right > b.left && Math.abs(a.y - b.y) < 34),
        )
        expect(collision).toBe(false)
        expect(
          boxes.every((b) => b.left >= -scene.left && b.right <= scene.width - scene.left),
        ).toBe(true)
      }
    }
  }
  expect(JSON.stringify(w)).toBe(before)
})
