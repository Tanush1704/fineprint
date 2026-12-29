# Fineprint architecture

CP-01 implements the offline domain and contract checks. CP-02 adds POST /analyse alongside GET /health. See [live measurements](docs/CP-02-VERIFICATION.md). The workspace is in memory through CP-08.

## Boundaries

React and TypeScript own a local project snapshot. One reducer applies validated changes. Derived selectors produce the tree, document, checklist, questions and export from the same revision. IndexedDB transactions persist accepted changes, history and drafts locally. SVG paths and D3 layout utilities allow organic geometry without a node-card framework.

Stateless FastAPI with Pydantic validates proposed transitions and isolates model credentials. Initial analysis accepts a source ID, text and optional title. POST /scope/reply requires project context and a base revision. The browser discards mismatched responses. Vite proxies health locally. For Vercel and Render configure routing and explicit allowed origins before release.

## Implemented v1 contract

[Complete synthetic JSON](shared/synthetic-project.json) · [Pydantic authority](backend/app/domain.py) · [Generated TypeScript](frontend/src/domain.generated.ts)

```mermaid
flowchart LR
  State[ProjectState] --> Project
  State -->|ordered| Revision
  Revision --> RevisionEvent
  Revision --> Snapshot
  Snapshot --> Requirement
  Snapshot --> SourceMessage
  Requirement --> Evidence --> SourceMessage
  Requirement -->|visual parent| Requirement
  Snapshot --> Dependency -->|dependent and prerequisite| Requirement
  Snapshot --> DecisionGroup --> Requirement
  Snapshot --> Alternative --> DecisionGroup
  Alternative -->|zero or more members| Requirement
  Snapshot --> Question --> DecisionGroup
  Snapshot --> ProposedChange -->|target or candidate| Requirement
  RevisionEvent -->|optional change ID| ProposedChange
```

### Wire format and identity

JSON uses snake_case and schema_version "1". Reject unknown fields and versions. ProjectState.version equals the number of consecutive revisions starting at 1. The first event has base 0. Each revision contains its event and a complete immutable snapshot. Read the last snapshot for current state. Append against the current head, never replace history. Persisting that comparison atomically belongs to CP-09. These checks cannot detect replacement of a whole file by a different valid history.

IDs are opaque, unique within a project across entity kinds and independent of claim, label and position. Requirement revisions are addressed by (project, version, requirement ID). Retain old requirements as inactive. A message ID names one immutable text and origin, so no separate source version is needed. Timestamps, priority factors, editable drafts and coded reply bindings are deferred until used. Whole snapshots simplify recovery and historical comparison but repeat data and revalidate history on append.

### State rules

- Confirmed requires Client, Approved, Active or Inactive and at least one exact client span. Approved is reserved for Confirmed. Inactivation preserves evidence. Only active confirmations are eligible for current scope.
- Unclear client claims require a phrase. Missing carries no evidence. Conflict is now a distinct classification with at least two distinct client spans. Distinct spans alone cannot establish contradiction. Earlier classifications remain in history.
- Other classifications are Pending or Rejected. Rejected implies Inactive. AI suggestions stay Proposed or Inactive, except that an identified Missing gap may be Active. Active alternatives represent client choices only. They never confirm member requirements. An AI option is a proposal, not evidence.
- Evidence uses zero-based, half-open Unicode code-point ranges on unmodified text. Python slices and TypeScript Array.from agree. No normalisation, trimming, repair or UTF-16 indexing. Check bounds before slicing. Exact matching establishes provenance only. Semantic review is CP-03.
- A nullable parent_id gives each requirement at most one visual parent. Roots attach to the project. Directed dependency pairs point to prerequisites. Each graph separately rejects cycles including self-links. Opposite edges in different graphs are allowed. Group mode limits active alternatives to one for Exclusive, with no such limit for Compatible. Empty groups and empty member lists support lazy expansion. No automatic sibling or descendant mutation.
- Events describe additions, clarifications, proposals, approval, rejection, activation, deactivation, conflict and supersession. Include changed entity IDs after initialisation. Dependency pairs are compared between snapshots. Pending proposals name their creation base and keep immutable payloads. Approve against the immediately following head or reissue after intervening revisions. Stale proposals can still be rejected. Events are records, not an executable diff or full review workflow. Future undo appends a restoration.
- Pydantic frozen records and tuples enforce runtime integrity. backend/contracts.py translates the required-field JSON Schema subset into readonly TS. Pytest compares generated output byte for byte. Extend the generator before using new schema constructs. Static TS does not validate untrusted JSON or enforce cross-record rules. Frontend evidence helpers freeze source copies and check spans. Validate external snapshots with Pydantic before use. No second dependency or handwritten TS model set.

## Planned processing and safeguards

1. Warn before external processing and encourage redaction. Limit size and request rate. Treat text as untrusted data, escape output and avoid content logs or server persistence.
2. A provider-independent adapter requests strict structured candidates. Validate enums, bounds, IDs and graph integrity before use. No model may write directly to state.
3. Verify each quote against unchanged source text. Convert browser UTF-16 indices to Unicode code points at boundaries. Repair an offset only on a unique exact match. Reject ambiguous matches. Missing fields have no invented spans.
4. Check the containing clause and surrounding context for negation, uncertainty, conditions, actor, numbers, dates and conflicting statements. A separate structured semantic check returns ENTAILS, CONTRADICTS or UNCERTAIN with rationale. Withhold on disagreement, invalid output or uncertainty. Reject contradicted candidates. Require review for nonliteral claims, edits, conflicts and replies.
5. Match explicit codes only to the exact saved question and option version. Cite both token and option. Withhold stale or ambiguous codes and empty Other answers. Free text proposes mappings for review. Never infer acceptance of conditional impacts.
6. Rank open questions by 3 × scope + 2 × dependency + 2 × deadline + rework risk, each factor 0–2. Prefer prerequisites on ties. Explain scores and support reordering. Generate material alternatives lazily.
7. Apply approved changes atomically after revalidation. Recompute projections. Test rejection, undo, stale snapshots and failed writes.

On transient failure retry at most once. For timeout, quota, malformed responses or no provider, retain source and draft. Offer local vague-term and date hints, gap templates, manual span selection, review and copy. No new automatic confirmation. No paid provider selected.

## CP-02 initial extraction boundary

POST /analyse → bounded UTF-8 JSON → AnalysisInput → Provider.extract → Extraction → deterministic citation resolution → unverified Analysis. No ProjectState input, write access, review approval, tool calling or fallback model. The assistant prompt is [v5](backend/app/analysis_v5.txt). System instructions and JSON-encoded client_text travel separately. Only the client text is sent from the input. Prompt injection and semantic errors remain possible.

- The provider protocol accepts instructions, text and a generated schema. Groq uses strict chat completions, Gemini uses generateContent JSON schema. The portable schema inlines references and keeps required keys, types, enums and closed objects. Local Pydantic enforces additional constraints. A malformed candidate or unmatched quote rejects the batch. Empty extraction is valid for irrelevant input.
- At most 24 findings and three missing decisions. Each claim carries a kind, explicit/implied/speculative/gap basis and one to three exact citations. Gap anchors identify the trigger only. Contradictions need two distinct quotes. Context must be immediately adjacent and exact. Overlapping repeats count. Ambiguous anchors are null, never guessed. CP-01 Evidence verifies resolved code-point offsets. All results require review, including exact matches. This separate contract cannot assign a canonical classification.
- Up to 24 KiB per request, 4,000 code points of text, ten seconds to upload and ten valid requests per minute per worker. This shared cap is not distributed protection or a token budget. Fixed HTTPS hosts, no redirect following or environment proxies. At most 3,072 generation tokens, 128 KiB provider envelope and 15 seconds per attempt. One retry after 250 ms for timeouts, transport failures, HTTP 408/500/502/503/504 only. No automatic retry on quota, credentials, bad JSON or invalid claims.
- Errors use 408/413/415/422 for input, 429 for rate or quota, 502 for upstream rejection or unsafe output, 503 for configuration or availability and 504 for provider timeout. Do not log bodies or keys. Responses include model, provider, attempts, elapsed milliseconds including retries and available token counts from the successful attempt only. No usage database. Future deployment needs explicit consent, access controls and redaction of platform logs.

The internal extraction schema includes required candidates, vague_terms and missing_decisions arrays. The endpoint returns a single flat list of unverified findings. Shared caps apply to the combined list. Review all claims against evidence, including redundant labels. No automatic confirmation or approval is possible here.

Before provider access, a narrow English instruction override pattern withholds the suffix beginning at the first match. Partial requests also append [partial v1](backend/app/partial_v1.txt) to v5 and report prompt_version 5-partial-1. The response reports withheld_from as a zero-based code-point offset, null for full processing. Empty prefixes return 422. Verify every quote and context against the visible prefix and resolve against the immutable original. This conservative guard may omit legitimate instructions and miss other injections. Downstream interfaces must surface partial analysis and allow source review.

## CP-03 On Record

POST /analyse/verified accepts only the same initial request as /analyse. Both share body limits, rate budget, provider configuration, timeouts and no-store responses. This endpoint owns extraction so callers cannot submit a fabricated approval, origin, model answer or prior project. It returns the unmodified extraction, outcomes in candidate order, partial status, limitations, verification metrics and a validated schema-v1 ProjectState at revision one. IDs are local to this new project. Reanalysis starts a new project. No writes or chronological reply processing occur.

1. Recompute the CP-02 withholding boundary from the immutable client message. Re-resolve each original quote and its adjacent context. Check exact equality to the supplied source ID, span and quote. Ambiguity, missing evidence, invalid spans and context mismatches have no canonical record. Quotes must be in the visible prefix. Partial inputs cannot generate confirmed claims, gaps or a second model call.
2. Whole-statement rules admit only narrowly recognised explicit English constructions, including counted objects, some content responsibilities, features and polarity-preserving exclusions. The website example yields the concrete object while the raw statement and unresolved findings retain the qualifiers. Review dates, exceptional or contingent language, nonliteral claims and unknown constructions. No automatic expansion of scope. Role, unit, quantity and capability checks block suspect wording before advisory assessment. A missing decision requires an explicit unresolved trigger. Its citation stays on the audit item, never on the Missing domain fact.
3. Compare unqualified mandatory dates for the same launch and opposite required-scope assertions with the same subject. Retain all conflicting spans. The helper accepts distinct messages for comparison tests. The HTTP flow accepts one initial request only. Different actors, phases or change language do not establish a conflict through these narrow rules. Other potential contradictions remain pending.
4. Remaining ambiguous paraphrases share at most one 15-second provider call using [verifier v1](backend/app/verify_v1.txt). No verifier retries. Only complete, unique candidate-ID coverage and enum-only verdicts are accepted. Malformed responses, timeout, quota or outage retain manual review. The model provides an advisory opinion, never permission to promote. The response includes fixed explanations, no generated reasoning. Usage for extraction and verification is separate. Verification time includes rules and snapshot construction.
5. Assemble a frozen CP-01 state and validate all invariants before returning. Approved means the local automatic admission gate passed for a direct client fact. It is not evidence of a human action. Other claims remain Pending. Exact duplicates sharing category, basis, canonical wording, classification and evidence share one record. Every candidate retains its own outcome and original quotes. Conservative matching intentionally leaves near-duplicates intact.

These are precision-oriented heuristics. Source identity is asserted by the caller. The recogniser has limited language, vocabulary and clause coverage. The advisory model may misunderstand meaning or follow hostile text. Match integrity does not prove entailment. The underlying CP-01 validator alone checks structure and provenance, so future writes must use an admission gate too.

## CP-04 deterministic scope engine

[Scope operations](backend/app/scope.py) consume a validated ProjectState. POST /analyse/verified returns a workspace alongside the state. Each projection is frozen, derived from the head, and labelled by project and version. Discard it whenever the head changes. The backend functions accept trusted domain instances. No new endpoint accepts arbitrary client-authored confirmations.

### Structure and lifecycle

- The project ID is the single root. Requirement nodes retain their canonical fields and evidence. Group multiple top-level peers by category only when there is more than one category. A decision group decorates its requirement. Options attach below the owner. Explicit parents take precedence. A uniquely owned conditional member can sit under its option. Shared members have a single visual home.
- Parent and child IDs describe presentation. Prerequisite links run from prerequisite to dependent, independently of geometry. A visual ancestor masks its subtree while inactive. Its classification alone does not impose a logical dependency. Explicit logical links control question eligibility. Alternative member IDs establish conditional links, with OR within one group and AND across groups. Reject cycles involving conditions in either hierarchy or logical prerequisites.
- Optional preferred and expanded booleans default to false and are omitted when false, preserving prior v1 round trips. Older builds cannot consume populated extensions. Members imply expansion. An empty option remains unexplored unless explicitly marked expanded. No descendants or hypothetical features are generated.
- change_branch checks the supplied head version, then returns a revalidated new revision. Select records a local preference on a Proposed option. Only an Exclusive group parks its other proposals. Compatible preferences coexist. Reconsider restores an inactive option to Proposed. A confirmed owner and active client choice are both required for conditional scope. Local actions cannot replace a client choice. Deactivation keeps evidence and descendants. Activation restores a prior lifecycle, never assigns a new approval. Rejected claims are not reactivated. Future application of replies belongs to Redline.
- ripple traverses outgoing edges breadth first with one result per reachable requirement, shortest distance and all incoming causes. Dependency means an explicit prerequisite path exists. Possible covers hierarchical and conditional reach alone. Neither means the dependent is invalid. Reconsideration IDs include downstream non-inactive records. Unaffected means outside the traversal. Irrelevant questions compare current eligibility with hypothetical withdrawal, without changing state. Inactive options associated with affected owners or members remain available for reconsideration.

### Clarification policy

Use the Round 1 submission (page 8) formula 3S + 2D + 2T + R, range 0–16. These deterministic factor mappings are engineering defaults for the submission's 0–2 scale, not learned estimates.

| Factor | Assignment |
| --- | --- |
| Scope S | 2 for conflicts, deliverable/feature/scope/constraint/responsibility decisions or downstream impact, otherwise 1 |
| Dependency D | Distinct potentially relevant downstream questions capped at 2, ignoring hierarchy alone |
| Deadline T | 2 for deadlines or date/when questions, 1 for downstream deadlines, otherwise 0 |
| Rework R | 2 for conflict, consequential scope or downstream impact, otherwise 1 |

Gate unresolved prerequisites first. Sort eligible questions by descending score, then uncapped distinct dependent question count so prerequisites with wider reach win ties, then stable ID. An optional order moves selected eligible questions to the front without changing state. Inactive choices and excluded prerequisites cannot boost priority. For each known option expose relevant IDs and those unique to other exclusive branches. Shared decisions are preserved.

Prefer saved questions. Otherwise derive narrow contextual prompts from existing gaps, ambiguity and conflicts. Avoid unsupported proposals, concrete dates waiting for review and partial requests. Explicit exclusions are matched by normalised subject or prerequisite links. Equivalent text is collapsed after case, spacing and trailing punctuation normalisation. Open count includes distinct relevant decisions waiting on prerequisites, excluding unselected conditional members and review-only items. The ordered list contains askable questions only. Copy at most the first three together.

The engine does not infer arbitrary semantic equivalence or discover undocumented dependencies from prose. CP-03 can return a flat graph. Only recorded relationships justify impact claims. Projection, ranking and traversal make zero inference calls.

## CP-05 view boundary

POST /analyse/verified accepts an optional project title up to 80 characters. The title names the returned project. The browser consumes generated Workspace and ProjectState contracts, checks revision identity, tree connectivity and exact evidence spans, then renders the server projection in memory. The two explicit synthetic examples are generated by running `backend/.venv/bin/python backend/tree_samples.py` and checked against the Python projector.

POST /scope/ripple accepts state and changed_id in a bounded 1 MiB JSON body. It validates the supplied state and calls the deterministic CP-04 engine with no repository write or provider call. This stateless preview makes no assertion about the provenance of a submitted state.

Canvas text metrics determine SVG label extents. Subtree weights allocate independent vertical bands on either side of the trunk. Bézier paths connect parent junctions and measured child positions. A ResizeObserver adjusts the view. Camera, folds, selection, inspector size and alternative visibility stay outside the revision. Arbitrarily wide flat graphs can require panning because they lack intermediate branches to fold.

## CP-05.1 compound evidence and decision identity

The standalone extraction route retains v5. Verified analysis uses a constrained gap schema and a separate atomic prompt. Partial requests keep the existing quarantine route. For completely recognised compound messages with unique bounded sentences, the provider selects request-local sentence IDs. The server resolves each ID to the verbatim text before the existing citation, uniqueness and Unicode offset checks. Unknown keys fail validation. The response identifies this method as `5-sentences-1`.

The recogniser requires a complete positive request with an actor and coordinated actions. It handles a restricted set of ownership, quality, timing and uncertainty clauses. Unknown trailing clauses, conflicting ownership or recognised qualifications prevent the new rule from admitting the message. The original conservative rules still apply. A literal approved core and an exact complete sentence permit splitting other explicit actions from that same sentence. Each derived assessment has a clause suffix on the originating candidate ID. Ambiguous modifiers and explicitly uncertain options stay pending with source evidence. A failed call produces no workspace. An empty extraction stays empty.

Canonical records share identity across duplicate interpretations of a recognised uncertainty. Each assessment still references its record. The ranker projects distinct open decision texts with their contributing IDs, including blocked decisions, before selecting askable questions. The header counts that projection and the brief renders it once. Other unconfirmed records are separate reviews. Area headings and compact labels are visual projections only.

## CP-06 document projections and edits

The browser holds a single in-memory project head and a temporary edit draft keyed to its base revision. The pure brief selector reads the generated workspace, classifies available active confirmations, groups open decisions separately from review items and renders plain text from the same rows. A role-specific heading requires identifiable ownership. The client message comes from the existing deterministic ranker.

POST /scope/edit accepts state, version, claim and either an existing target ID or an addition category. A 1 MiB body limit and 500-character single-line edit limit apply. The service validates the entire graph, refuses a mismatched base version with HTTP 409 and appends a validated revision. Existing IDs and original sources survive. Spacing and limited sentence case or terminal full stops in plain prose can retain evidence. Other edits become pending freelancer proposals with no inherited citations. Saved questions about replaced wording are bypassed. Earlier evidence remains on prior revisions. Editing uses no provider.

The browser serialises saves, checks project and returned revision identity and retains failed drafts. The server is stateless. Revisions protect one workspace against stale edits and provide no shared head across devices or tabs. CP-09 adds browser-local recovery and cross-tab write checks. Repeated snapshots grow with the number of edits.

## CP-07 interpretation boundary

POST `/scope/interpretations` accepts state, version, target and an explore, other, select, deactivate or reconsider command. A browser lock and per-worker project/version/decision guard prevent concurrent repeats. Only an uncached exploration of an eligible decision invokes Groq. One structured attempt has a 15-second outer timeout and shares the local request budget. Context is capped at 4,500 characters and includes the project title, decision wording and evidence, available confirmed deliverables, constraints, deadlines, exclusions, neighbours and up to four confirmed features.

The server supplies identifiers and parent groups. It validates one to three suggestions before appending a revision. Each new option references its source revision. Comparing archived and current decision context allows reuse across unrelated edits. A changed context retains the old option with a warning and blocks preference until reviewed through a new proposal. The project holds this cache across local sessions from CP-09. UI responses must match project, parent and expected revision. Proposed dependencies remain text. Scope Ripple traverses recorded edges only. On Record remains the evidence gate. CP-07 offers one generation level and no automatic descendants.

## CP-08 reply boundary

The stateless POST /scope/reply command takes the in-memory project, expected head version and one action. The request body limit is 4 MiB. A reply can contain up to 4,000 code points. The browser serialises edits, choices and replies. Each worker rejects concurrent duplicate reply processing. The browser checks the returned project, expected revision, tree, reply text and evidence before replacing its head. This protects one open workspace. The service cannot compare independently submitted copies against a shared authoritative head.

- **Analyse** segments the unmodified client source into at most 24 passages with code-point offsets. Numbered answers require a user-identified historical question list. Each answer must map uniquely to a still-applicable question with the same target and wording. An exact choice statement matching one available label can skip inference. Detected instruction overrides are quarantined with no operation.
- **Inference** uses one structured call at most, sharing the rate budget and a 15-second outer timeout. The model sees the new passages, up to 30 ranked scope items, 24 alternatives, ten questions and any answer mapping, capped at 11,000 serialized characters. It returns up to 16 typed hints pointing at local indices. It cannot author replacement prose, evidence offsets, graph IDs or approvals.
- **Verification** resolves full passages, checks ownership of alternatives, calls the CP-03 literal and conflict checks and traverses CP-04 dependencies. A narrow, single, matching literal clarification without material dependencies or competing commitments may pass automatically. Conditional, contradictory and unsupported suggestions stay held. Pending changes require an explicit decision. An exact quote establishes provenance. Reviewers must also check meaning, scope and the proposed target.
- **Approve, reject and all** consume eligible current lines. Each revision carries its immutable reply ID, optional question version, event, UTC time, review outcomes, affected IDs and snapshot. Before-state is addressed by the revision preceding that reply and the stable target. Proposed wording comes from its exact passage. Removal retires the existing target. Only exclusive siblings are parked by a selection. Reconsideration markers do not grant confirmation. Option comparison batches track decision evidence, linked scope, constraints, exclusions and related vocabulary. Unrelated additions retain the cached batch.
- **Inspect** projects a historical prefix without replacing the editable head. **Restore** appends an earlier snapshot as a new revision, retaining all sources and retiring later requirements. Later interpretations and rejected changes remain inspectable in their historical versions. No inference runs for review, read or restore.

## CP-09 · Durable local snapshots

Native IndexedDB database `fineprint` version 1 creates the `projects` store keyed by project ID on the initial upgrade. Each row contains a versioned backup, random write token, last update time and derived open count for the list. There is no independent editable tree or brief. The backup holds canonical ProjectState including sources, decision groups, alternatives and their source versions, questions and Redline bindings, review outcomes and complete revision snapshots. Preferences keep the reply, original list version, inspector size and tabs, selected node, document mode, folds and branch visibility separate from scope. Pan, zoom, temporary edit inputs and historical previews are transient.

One per-tab queue orders saves. A canonical change starts a write immediately. Preference and draft edits debounce for 300 ms. Page hide and visibility changes request an early flush. A strict-durability read/write transaction compares the previous token and revision before replacing a row. Completion drives the saved indicator. Aborts retain the prior committed record. BroadcastChannel and focus checks signal external edits. Token comparisons also protect drafts at an unchanged revision, deletion and simultaneous first inserts. There is no automatic merge. Closing abruptly can lose an outstanding transaction or draft.

POST /scope/open accepts a maximum 4 MiB of JSON. The version 1 envelope has format fineprint-project, version, demo, state and preferences. Duplicate JSON keys, incompatible versions, unexpected fields, invalid spans, broken revision chains and graph errors fail before import. The local backend validates and derives the workspace without invoking a model. The browser checks connectivity. Text renders through React and Markdown escapes markup. Validation establishes internal consistency only. It cannot authenticate authorship. Copies receive new project IDs and preserve internal references. Full history grows with edits and the earlier per-operation body limits still apply.

The only database migration is creation from version 0. Unsupported database upgrades abort. A newer database fails closed when opened at v1. Future schemas require explicit transactional migrations and separate backup readers. Never silently reset an incompatible store. Local storage is unencrypted. The server holds provider configuration and receives full snapshots for validation. No analytics, remote storage or new runtime dependency is involved.

## CP-10 projection changes

The browser builds Copy all from the full ordered list of eligible questions. The API retains its short message for compatibility. Memoised projections and a bounded text measurement cache are disposable. Invalidate obsolete inspector responses when the selection or revision changes. Recovery from rejected generation uses an explicit new attempt or the existing manual proposal command. Verification, approval and IndexedDB formats are unchanged.
