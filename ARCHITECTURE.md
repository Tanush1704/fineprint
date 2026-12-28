# Architecture proposal

Only GET /health and a connectivity page exist at CP-00. Everything below describes future checkpoints.

## Boundaries

React and TypeScript own a local project snapshot. One reducer applies validated changes. Derived selectors produce the tree, document, checklist, questions and export from the same revision. IndexedDB transactions will persist accepted changes, history and drafts locally. SVG paths and D3 layout utilities allow organic geometry without a node-card framework.

Stateless FastAPI with Pydantic validates proposed transitions and isolates model credentials. Planned POST /analyse and /reply accept bounded source and relevant project context with a base revision. Return proposed operations and reasons. Discard stale responses. Vite proxies health locally. For Vercel and Render configure routing and explicit allowed origins before release.

## Proposed records

| Record | Fields and invariants |
| --- | --- |
| Project | ID, schema version, head revision, source and revision indexes, draft |
| Source | Stable ID, request or reply origin, immutable text, version, timestamp |
| Evidence | Source ID/version, half-open Unicode code-point bounds, exact quote, optional question version and option text |
| Requirement revision | Stable requirement ID, revision ID, predecessor, category, claim, origin, status, evidence list, review state, activity, conflict references |
| Edge | Versioned endpoints, prerequisite, exclusion or compatibility relation. Reject dangling links, self-dependencies and prerequisite cycles |
| Decision | Question ID/version, exact wording, immutable option IDs/text, conditional impacts, selection mode, priority factors |
| Change event | Base revision, proposed changes, affected IDs, evidence, approval or rejection, time and prior revision references |

Independent nodes have no prerequisite. Use a stable primary parent for display and cross-links for additional dependencies. Never duplicate a requirement to draw it. Traverse affected descendants for review on changes. Do not invalidate unrelated decisions. Preserve inactive paths. Undo appends a restorative revision. Draft wording remains distinct from confirmed claims.

## Processing and safeguards

1. Warn before external processing and encourage redaction. Limit size and request rate. Treat text as untrusted data, escape output and avoid content logs or server persistence.
2. A provider-independent adapter requests strict structured candidates. Validate enums, bounds, IDs and graph integrity before use. No model may write directly to state.
3. Verify each quote against unchanged source text. Convert browser UTF-16 indices to Unicode code points at boundaries. Repair an offset only on a unique exact match. Reject ambiguous matches. Missing fields have no invented spans.
4. Check the containing clause and surrounding context for negation, uncertainty, conditions, actor, numbers, dates and conflicting statements. A separate structured semantic check returns ENTAILS, CONTRADICTS or UNCERTAIN with rationale. Withhold on disagreement, invalid output or uncertainty. Reject contradicted candidates. Require review for nonliteral claims, edits, conflicts and replies.
5. Match explicit codes only to the exact saved question and option version. Cite both token and option. Withhold stale or ambiguous codes and empty Other answers. Free text proposes mappings for review. Never infer acceptance of conditional impacts.
6. Rank open questions by 3 × scope + 2 × dependency + 2 × deadline + rework risk, each factor 0–2. Prefer prerequisites on ties. Explain scores and support reordering. Generate material alternatives lazily.
7. Apply approved changes atomically after revalidation. Recompute projections. Test rejection, undo, stale snapshots and failed writes.

On transient failure retry at most once. For timeout, quota, malformed responses or no provider, retain source and draft. Offer local vague-term and date hints, gap templates, manual span selection, review and copy. No new automatic confirmation. No paid provider selected.
