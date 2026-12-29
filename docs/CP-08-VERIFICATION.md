# CP-08 verification · 29 December 2026 IST

Base CP-07 at 9a9ac70. Work isolated on checkpoint/cp-08. All conversations used for this checkpoint were synthetic. See [architecture](../ARCHITECTURE.md) for verification and revision boundaries and [README](../README.md) for reproduction.

## Real browser checks

Desktop Chrome ran the actual Vite workspace and local FastAPI service with Groq openai/gpt-oss-120b. Each row below used one model request. Provider time is measured by the backend. Browser time includes the initiating interaction and HTTP response. No verifier call was needed for the initial extraction.

| Operation | Browser ms | Provider ms | Input tokens | Output tokens |
|---|---:|---:|---:|---:|
| Initial florist analysis | 881 | 796 | 756 | 337 |
| Explore ordering | 1416 | 1369 | 595 | 480 |
| First selection, rejected HTTP 502 | 1143 | 1095 | 604 | 236 |
| Website amendment | 788 | 725 | 594 | 174 |
| Conditional payments | 823 | 767 | 593 | 138 |
| Five provider calls | | | 3142 | 1365 |

**A · Resolve ordering.** The initial analysis left ordering and modern design open. Split View generated phone, web form and email submission as exclusive alternatives. The first AI-assisted selection failed reference validation. Its raw output was not retained, so the exact offending reference is unknown. A local correctly indexed selection against the same captured state passed. Added a direct path for an explicit unique label and checked its owner and evidence through the same proposal gate.

To conserve quota, the resumed Chrome run reused the two original successful HTTP responses for extraction and expansion. No replacement model output was invented. Reviewing the explicit phone choice took 46 ms and approving it took 45 ms in the browser with zero provider calls. The accepted leaf became active, its exclusive siblings remained inspectable, the brief included the client statement and open decisions fell from two to one. Only design remained open.

**B · Amend and restore.** A new live reply requested a five-page website. Redline kept the original website until approval. Approval took 41 ms in Chrome without a model call. The brief changed at v6. The history navigator showed the exact earlier selection at v4. Restoring it produced v7, preserving the intermediate versions. This live graph had no recorded downstream links. A separate offline Willow Bakery case selected an inactive WhatsApp ordering option and showed Cart & checkout as direct, with Payment method and Order confirmation as potential impacts. The brief marked downstream work for reconsideration.

**C · Preserve uncertainty.** A new live budget-dependent payment request at v8 was held. The complete requirement collection equalled the preceding snapshot. No payment feature was confirmed.

## Screenshots

[Original](screenshots/cp08/original.png) · [Pasted reply](screenshots/cp08/pasted.png) · [Selected branch](screenshots/cp08/updated.png) · [Updated brief](screenshots/cp08/brief.png) · [Material review](screenshots/cp08/review.png) · [Live ripple](screenshots/cp08/ripple.png) · [Known dependencies in demo](screenshots/cp08/known-impact.png) · [Amended brief](screenshots/cp08/amended.png) · [Historical evidence](screenshots/cp08/history.png) · [Restored version](screenshots/cp08/restored.png) · [Held reply](screenshots/cp08/held.png)

All captures are real Chrome renders. After the first run, the parent repeated the accepted answer and a substring assertion matched both leaves. The parent now keeps its decision label. A separate browser pass used captured successful responses for visual verification and exact option-label checks. The selected branch, updated brief, history and restoration images come from that pass. Capture timestamps therefore differ across runs. No replay timing was counted as a new live measurement.

## Regression evidence

- 269 pytest tests passed, including 26 new Redline cases. They exercise single and multiple answers, old and ambiguous numbering, partial approvals, inactive and compatible options, dates, ownership, addition, removal, exclusion, contradiction, speculation, irrelevance, immutable spans, decimal and Unicode wording, injection quarantine, stale commands, rejected changes, rollback, independent scope and cache reuse. Provider fixtures exercise reference validation and failure paths offline.
- 27 Vitest checks and 16 offline Chrome checks passed, including the previous tree, brief, clipboard and Split View suite, reply draft preservation, failed approval recovery, history and restoration. The opt-in live conversation ran in stages as described above. Older bulk and opt-in live suites were left off to stay within free-tier quota.
- Offline semantic evaluation covered 33 main and six reserved cases. Six and two supported confirmations respectively. Four valid main cases remained held for review. The original admission rules remain conservative.
- Generated TypeScript drift check, Ruff, pip dependency check, ESLint, TypeScript, Vite production build, startup smoke and whitespace checks passed. An unnecessary regex escape was corrected after lint. Starlette issued the pre-existing TestClient deprecation warning. Pip disabled its unwritable cache.

## Limits

English heuristics and model target assignment can miss meaning. Multiple changes in one passage or competing updates to one target can require separate replies. Exact option matching is deliberately narrow. Ambiguous or bare answers can stay held. Reviewers must check actor, category, quantities and polarity before approval. Dependency traversal sees only previously recorded edges. Related vocabulary is an approximation for cache invalidation.

Snapshots are local to the current session and grow with each revision. Full history is sent to the local backend. Only bounded context is submitted to the model. Request size limits apply. Historical demo snapshots without timestamps are explicitly labelled. Stale and concurrent protections apply within a workspace and worker. There is no shared authoritative database, multi-device conflict resolution or persistence. No new export flow was introduced.
