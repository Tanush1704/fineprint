// Only lift a name from the original request, never from generated suggestions.
const named =
  /\b(?:brand|company|business|studio|shop|store|bakery|restaurant|project|product|app|organisation|organization|startup|agency)(?:\s+name)?\s*(?:[,:–—-]\s*|(?:is called|is named|called|named|is)\s+)|\b(?:our|my) name for (?:it|the project) is\s+/giu
const business =
  /\b(?:(?:my|our) (?:[\p{L}-]+ )?(?:brand|business|company|project|studio|shop|store|bakery)|(?:we|i) (?:own|run|operate))\s+/giu
const beneficiary =
  /\b(?:website|site|app|portal|logo|brochure|poster|dashboard|platform|catalogue|catalog|report|project)\s+for\s+/giu
const namePart = /^(?:\p{Lu}|\d|[a-z]+[A-Z])[\p{L}\p{M}\d’'&-]*/u
const objective =
  /\b(?:website|landing page|web app|mobile app|app|portal|dashboard|logo|brand identity|brochure|poster|catalogue|catalog|platform|report|newsletter|video|presentation|online store|booking system|flyer)\b/i

function sourceName(text: string) {
  for (const pattern of [named, business, beneficiary]) {
    for (const match of text.matchAll(pattern)) {
      const tail = text.slice(match.index + match[0].length)
      const quoted = tail.match(/^["“‘']([^"”’'\n]{1,80})["”’']/u)?.[1]
      const parts: string[] = []
      for (const word of tail.split(/\s+/, 6)) {
        const part = word.match(namePart)?.[0]
        if (
          !part ||
          /^(?:We|I|Our|My|Theirs|It|Please|And|With|For|But|They|You|A|An|This|That|Customers|Users|Online|Modern|New|Mobile|Website)$/i.test(
            part,
          )
        )
          break
        parts.push(part)
        if (part !== word) break
      }
      const title = (quoted ?? parts.join(' ')).trim()
      if (
        title &&
        title.length <= 80 &&
        !/^(?:The|Not|None|Unknown|TBD|Untitled|Unclear|Missing|Optional|No|Yes)$/i.test(title)
      )
        return title
    }
  }
}

export function projectName(manual: string, source: string, deliverable?: string) {
  if (manual.trim()) return manual.trim()
  const name = sourceName(source)
  if (name) return name
  const item = source.match(objective)
  const start = item?.index ?? 0
  const subject =
    item &&
    source
      .slice(Math.max(0, start - 36), start)
      .match(
        /\b(?:jewell?ery|bakery|portfolio|restaurant|fitness|school|photography|travel|e-commerce|booking|inventory|sales|training|marketing|product|event|wedding|business|company|fashion)\s+$/i,
      )
  const goal = item ? (subject?.[0] ?? '') + item[0] : deliverable?.trim()
  return goal
    ? Array.from(goal[0].toUpperCase() + goal.slice(1))
        .slice(0, 80)
        .join('')
    : 'Untitled Project'
}
