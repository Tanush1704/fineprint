import type { Evidence, SourceMessage } from './domain.generated'

// Array.from iterates code points. Native JS string offsets count UTF-16 units.
export function matchesEvidence(ref: Evidence, sources: readonly SourceMessage[]): boolean {
  const source = sources.find(item => item.id === ref.source_id)
  if (!source) return false
  const points = Array.from(source.text)
  const { start, end, quote } = ref
  return Number.isSafeInteger(start) && Number.isSafeInteger(end)
    && start >= 0 && start < end && end <= points.length
    && /\S/u.test(quote) && points.slice(start, end).join('') === quote
}

export function immutableSource(source: SourceMessage): SourceMessage {
  return Object.freeze({ ...source })
}
