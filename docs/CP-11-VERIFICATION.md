# CP-11 verification · 30 December 2026 IST

CP-10 was clean at 082b7b5 on main, matched its annotated tag and passed Git object verification before branch creation. The [organiser schedule](https://wecodecoders.in/events/hackthefuture) closes Round 2 on 31 December at 10:00 IST. This checkpoint covers local readiness. Public deployment and submission remain separate.

## Fresh evaluation

The eight assistant-authored examples in [cp11.json](../backend/evaluation/cp11.json) were written before inference. SHA-256 was 7b0dd3bca5120ee5ecf6b3d3447a559863f08d38458ed51169dd55c0fd4d1019 before and after. Rows contain domain, request, expected confirmations, other expectations, decision to explore, follow-up and expected change. The examples exercise known weaknesses and are not blind human research. The synthetic Florist browser journey is a reused development case. Older semantic and reserved fixtures were scored separately.

With the local servers and a verified free-only Groq configuration, run `backend/.venv/bin/python backend/cp11_eval.py --live` for the fixed cohort or `--recheck` for the five affected requests. The script sends only the fixed inputs, waits eight seconds between operations and stops on quota failure. Results vary. The counts below were reviewed manually against the frozen rows. Historical first-pass numbers precede the Redline and final prompt corrections.

| Domain | Supported / expected first pass | First result and follow-up |
| --- | --- | --- |
| Retail | 3/3 | Website, browsing and comparison supported. Clean design and ordering open. Intake options valid. Replacement misread as Addition |
| Education | 3/3 | Portal, lesson download and video owner supported. Registration open. Options returned. Replacement misread as Addition |
| Print | 1/1 | Preserved six posters |
| Spanish | 1/1 | Mobile application in original language |
| Events | 0/0 | Both launch dates in conflict. One clarification |
| Membership | 0/1 | Login exclusion held for review. Dashboard stayed unconfirmed but its displayed claim lost the condition. Hosting Missing |
| Injection | 0/1 | Partial extraction rejected upstream, HTTP 502. No injected scope. Legitimate newsletter also unavailable |
| Agency | 1/1 | Responsibility supported, redundant Unclear images item |

### First pass

- 7/8 successful analysis responses. Nine supported confirmations out of nine emitted, **100% precision**, **9/11 recall (81.8%)**, zero unsupported confirmations. Recall includes the failed request and the held exclusion. Exact offsets matched 17/17 returned extraction citations. Failed requests have no quotations to score.
- Five questions addressed the expected topics. Three directly asked about design, launch or hosting. Two were weaker inclusion questions about ordering methods and registration. This is topic relevance by assistant inspection, not a user rating or complete question recall.
- Two of two explorations returned validated alternatives. Two of two follow-ups reached review, **0/2 correctly recognised amendments**. Both were pending, so neither silently changed the brief.
- Groq openai/gpt-oss-120b, 12 local API operations and one additional advisory call. Median round trip across the eight intake requests 909 ms, range 548–1,141 ms. Exploration 1,043 and 1,108 ms, reply 655 and 356 ms. Available usage 10,325 input and 3,475 output tokens.

### Corrections and recheck

Explicit replacements were being assigned target zero. Redline now maps a standalone replacement against a unique eligible confirmed claim and checks target consistency. Ambiguous mappings fail with a recovery message. Approval remains necessary. For order intake, an unrelated checkout or payment mention elsewhere in the project no longer authorises financial processing. The prompt narrows every field and the validator checks follow-ups as well. Exclusivity requires a narrow client single-method statement in addition to option wording. Two existing exclusive fixtures now explicitly state this prerequisite. A new test preserves the original generic case and expects Unknown.

On Record accepts a narrow Spanish grammar, literal counted print work, validated ISO deadline clauses and source-preserving supply/provide wording. Extra instructions cover verbatim quotes, conditional language and duplicated responsibilities. Extra override markers and clearer errors support recovery. No fuzzy quote repair or synthetic fallback.

- Five affected cases only, **6/6 precision, 6/9 recall**, zero unsupported, 12/12 exact citations. Retail and education each retained three supported facts. Both amendments reached the correct pending review, **2/2**. The dashboard condition was preserved. Login stayed held. The partial injection again returned 502 with specific resend guidance. The agency case now returned only Unclear images, losing the responsibility. Coverage is unstable. The five-case subset cannot establish an aggregate improvement.
- Retail intake succeeded without payment processing on both runs. Education regeneration was rejected for unsupported commitment or estimate wording. Recheck generation **1/2**, combined **3/4** across repeated attempts. The reply still worked without generated options. Manual proposals and deliberate retry remain available.
- Nine recheck API operations, median 832 ms. Available usage 6,767 input and 2,584 output tokens. The two rejected injection requests did not report token usage. Across evaluation and browser runs including retries the logs exposed 33,005 input and 14,391 output tokens. This is a lower bound, not a billing statement. No HTTP 429 observed in live runs.

## Regression and browser evidence

- 314 pytest and 29 Vitest tests passed. Contract drift, Ruff, ESLint, TypeScript, production build, pip consistency and clean startup smoke passed. Starlette warns about TestClient's httpx dependency.
- Prior 33 semantic controls produced six supported confirmations and four valid holds. Six previously reserved controls produced two supported confirmations. Zero unsupported confirmations across these controls. These are verifier fixtures, separate from live extraction.
- 29 offline Chrome tests passed together. Ten opt-in browser cases passed across targeted runs, including CP-09 fresh recovery, CP-10 imported verified state, the school and clinic corrections, two Split View projects, brief, tree and Redline. The private correction slot used a synthetic paraphrase with the same eight expectations. No original private request was resent.
- One complete fresh-profile live Florist scenario passed in 5.8 seconds of automation. Intake 888 ms, Split View 1,051 ms, exact selection 44 ms, amendment 422 ms, tentative reply 398 ms. The successful run reported 2,665 input and 1,214 output tokens. It copied questions, processed a selection, checked [pending review](screenshots/cp11/review.png) and [Ripple](screenshots/cp11/ripple.png), approved, checked the [updated brief](screenshots/cp11/amended.png), reloaded, downloaded Markdown, restored history and [held a tentative change](screenshots/cp11/held.png). One final pass in three attempts. Earlier test harness failures expected an unescaped Markdown hyphen and tried to click behind the open export menu. The assertions now check escaping and dismiss with Escape. A markup import test initially hit the duplicate project confirmation and now uses a distinct backup ID.
- Chrome at 1440×900, 1280×800, 1024×768, 768×1024 and 390×844 showed zero detected label collisions, clipping or page overflow on the tested Willow tree. Keyboard, focus, reduced motion, interrupted writes, stale tabs, deletion, malformed imports, exports and recovery passed. No physical-device or assistive technology certification.

## Submission gaps

The 90% recall target was missed. The 85% status target is unverified. Two independent human reviewers have not adjudicated 30 requests. Redline tests exercise more than 15 automated scenarios and ten new material edits retained no prior evidence, but the proposed independent invalid-change study is pending. Human-authored independent cases, discovery interviews, paired timing, clarification round savings and the four-of-five completion goal remain unmeasured.

See [traceability](CP-11-TRACEABILITY.md), [security and deployment gates](CP-11-SECURITY.md), [five-minute protocol](CP-11-USER-TEST.md) and [disclosures](DISCLOSURES.md). Before submission verify the private organiser checklist, actual team contributions, authorised hosting, reviewer access, shared quotas and deployed recovery. No deployment or submission performed.

## Three proposals for Round 3

1. Independently adjudicate multilingual and paraphrased requests, with explicit measures for held valid facts, duplicate topics and lost conditions.
2. Compare time and rounds in paired user sessions, then improve question wording and ordering based on observed mistakes.
3. Add cross-worker quota enforcement and privacy-preserving failure counts, then test recovery under concurrent reviewer traffic.
