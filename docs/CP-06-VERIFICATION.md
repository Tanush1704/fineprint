# CP-06 verification · 29 December 2026

Started at CP-05.1 commit 79e166c. Reviewed the existing documents, reports and visual direction. Browser checks ran on local Vite and FastAPI with Chrome.

## Results

- 217 backend tests, 26 frontend tests and 12 offline Chrome scenarios passed. The existing Starlette TestClient deprecation warning remains.
- Contract freshness, Ruff, ESLint, TypeScript, production build, pip dependencies and the startup smoke check passed. The offline semantic evaluation retained six confirmations in 33 main cases and two in six reserved cases. Four supported examples still need review.
- Browser checks read the clipboard after all four copy actions, simulated clipboard denial and HTTP 409, exercised keyboard saves, recovered a folded selection and checked a 390 × 844 viewport. Backend tests additionally sent a real stale base revision and verified rejection.
- A live portal request confirmed the portal, project viewing, downloads and photo supply, leaving style unclear. Adding activity reports to the portal removed it from confirmed deliverables. The clipboard contained the proposed wording marked To be confirmed. The corresponding tree leaf was selected. The measured request interval includes input entry and response parsing. Edits required no model call.

## Groq browser measurements

Each submission used openai/gpt-oss-120b with one extraction attempt and no advisory call.

| Case | Browser ms | Provider ms | Input tokens | Output tokens |
|---|---:|---:|---:|---:|
| Portal analysis, edit and copy workflow, analysis interval | 1061 | 923 | 754 | 360 |
| CP-05 studio | 890 | 812 | 1158 | 299 |
| CP-05.1 private bakery | 1553 | 1471 | 808 | 593 |
| School | 1117 | 1033 | 801 | 483 |
| Clinic, initial assertion failed | 1394 | 1308 | 802 | 662 |
| Clinic, repeat passed | 3517 | 3433 | 802 | 456 |

The first clinic response omitted the article “the” in a responsibility claim. On Record retained it as unclear. The matcher now accepts this omission only against the intact ownership clause and keeps the original source wording. Tests reject a changed actor or an added quantity. The rerun passed. Bakery, school and clinic ultimately each showed four confirmations and four open decisions. Model output can vary. No failed response was replaced with a demo.

## Screenshots

[Tree](screenshots/cp06/tree.png) · [Edited item](screenshots/cp06/edited.png) · [Full document](screenshots/cp06/document.png) · [Historical evidence](screenshots/cp06/evidence.png) · [Checklist](screenshots/cp06/checklist.png) use the labelled Willow Bakery demo. [Live portal after editing](screenshots/cp06/live.png) uses a synthetic input sent through Groq. The document screenshot uses a taller viewport to show the complete page.

## Limits

Single-session editing only. Clipboard permission depends on the browser. Material rephrasing can require fresh client evidence even when intended as a paraphrase. No completion tracking, reply processing, generation of new options, persistent storage or PDF export. Narrow checks used emulation. No physical device or assistive technology study.
