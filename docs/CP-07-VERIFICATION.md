# CP-07 verification · 29 December 2026 IST

Base CP-06 at 501e2d0. Split View runs inside Evidence. The [architecture](../ARCHITECTURE.md) describes context, cache and revision boundaries. The [README](../README.md) gives reproduction commands.

## Live browser observations

Groq openai/gpt-oss-120b via the local app. Seven development runs used seven extractions and seven generations, one of each per run, with no advisory calls. Entries give backend elapsed milliseconds followed by input/output tokens. Browser times include transport and handling. These are individual observations across prompt revisions.

| Run | Extraction | Generation | What happened |
|---|---|---|---|
| Florist 1 | 940 · 756/320 | 1049 · 441/466 | Browser interactions worked but sequential vs parallel development missed the ordering question. Added activity context and a sequencing guard. |
| Florist 2 | 1120 · 756/381 | 1269 · 516/481 | Cart, contact and phone options. |
| School 1 | 1168 · 754/298 | 1415 · 513/355 | Compatible conflicted with “only” labels. Added a fallback to Unknown for inconsistent relationships. |
| Florist 3 | 1131 · 756/330 | unavailable | HTTP 502 after 1323 ms in browser. Rejected unrelated ordering. Added customer order intake guidance and usage reporting for validation failures. |
| School 2 | 1756 · 754/330 | 2259 · 540/363 | 2318 ms in browser. Portal download only and email delivery only formed an exclusive group. |
| Florist 4 | 1525 · 756/397 | 1459 · 563/485 | Checkout assumed a gateway. Added a separate payment boundary and validation. |
| Florist 5 | 778 · 756/442 | 1015 · 593/464 | 1066 ms in browser. Web form, email and phone without payment processing. Relationship uncertain despite “only” labels. Preferring web form preserved alternatives. Phone was explicitly set aside. |

The final successful case for each project used exactly one exploration across collapse, reopening, switching views and keyboard selection. Confirmed deliverables stayed unchanged. The school run preceded the last commerce-specific fix. No synthetic substitution occurred. Five additional live analysis regressions passed, bringing the observed total to 19 provider calls. The private bakery request retained four confirmed and four open items (1272 ms, 808/659). The CP-06 edit and copy workflow took 748 ms for extraction (754/302). School (1119 ms, 801/573) and clinic each retained four confirmed and four open items. Studio took 1532 ms (1158/454). Clinic usage was not retained in this report. Historical bulk live evaluations were left off to conserve free quota.

## Regression results

- 243 pytest checks passed, including the new interpretation suite. Covered clear scope, cache hits, stale revisions and edits, exclusive, compatible and uncertain options, manual proposals, exclusions, duplicates, unsupported commitments, malformed output, unavailable provider, quota, timeout and overlapping requests. Starlette warned about deprecated TestClient integration with httpx.
- 27 Vitest checks passed. The initial preference fixture lacked a parent link and the tree validator rejected it. Correcting the fixture verified stale preference removal and checklist isolation.
- 14 offline Playwright tests passed in Chrome, including keyboard preference, reveal and collapse, manual ripple, failed generation, crowded layout, phone viewport, clipboard denial and edit preservation. Captured comparison screens also checked label overlap and clipping.
- Offline semantic evaluation ran 33 main and six reserved cases. Six and two confirmations respectively were supported. Four valid main cases remained held for review. No evidence threshold changed.
- Generated contract check, Ruff, pip check, ESLint, TypeScript, Vite production build and Vite to FastAPI smoke check passed.

## Browser evidence

[Before](screenshots/cp07/before.png) · [Expanded](screenshots/cp07/expanded.png) · [Comparison](screenshots/cp07/comparison.png) · [Preferred](screenshots/cp07/preferred.png) · [Inactive](screenshots/cp07/inactive.png) · [Ripple](screenshots/cp07/ripple.png) · [Brief](screenshots/cp07/brief.png) · [School](screenshots/cp07/school.png)

The live florist graph had no recorded downstream links and four unaffected items. A separate [manual Willow Bakery check](screenshots/cp07/known-impact.png) used the synthetic demo's existing Content dependency. Product photos appeared as a possible direct impact with seven unaffected items. Editing Content invalidated the preference without generating anything.

## Limits

Semantic filters use English wording and can miss paraphrases or reject safe mentions of exclusions. Exclusivity checks are conservative heuristics. Review proposals before discussing them with the client. A contextual edit can invalidate suggestions even if only wording changed. Legacy alternatives without a recorded source revision lack this comparison. The cache lasts for the open project and concurrent suppression is local to one worker. Only the selected decision expands. No recursive generation, client reply processing, persistence or PDF export was added.
