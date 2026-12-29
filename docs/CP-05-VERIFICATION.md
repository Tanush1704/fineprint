# CP-05 verification · 29 December 2026

Starting point CP-04 at df11b88. Reviewed both supplied botanical references with Minimal Willow Bakery as the primary composition. The custom tree has one rising trunk, curved branches, status leaves, short labels and a movable inspector. No ornamental scope items were added.

## Live check

Submitted “Build a modern website quickly.” as Studio North from Chrome through Vite and POST /analyse/verified. HTTP 200, complete analysis. Groq openai/gpt-oss-120b took 1,176 ms in one attempt, 1,055 input and 362 output tokens. Submission to parsed response took 1,245 ms. No additional advisory call. The website was confirmed and the two ambiguous terms remained unclear. This single observation tests connectivity and rendering. It does not measure general accuracy.

## Checks and fixes

- 191 pytest tests and 19 Vitest tests passed. Contract freshness, TypeScript production build, ESLint, Ruff, pip dependency check and Vite health smoke passed. Starlette warned about deprecated httpx TestClient support.
- Offline semantic evaluation ran 33 main and six reserved cases. Six and two were confirmed respectively. Four supported main cases remained held for review.
- Eight local Playwright cases passed plus the separate live case. The local scenarios use the two synthetic projections and simulated connectivity, provider limit, partial, empty and malformed responses. The real endpoint was used for synthetic Scope Ripple. Catalogue affected Online ordering directly and three requirements indirectly. The submitted state matched the fixture after view changes.
- The initial mixed tree clipped two right labels. Independent left and right bounds, folding and revised synthetic grouping addressed this. Chrome checked rendered label, ring, root and branch control bounds on the local captures. A resize timing failure led to refitting on resize and synchronising the keyboard test. Layout tests cover a single leaf, a 30-level chain, 100 siblings and multilingual labels.
- Desktop Chrome at 1440 × 900 and emulated 390 × 844 only. No physical phone, independent usability or screen-reader study. Very large expanded trees may need zoom and pan. The live capture predates final spacing and resize refinements and was retained to conserve quota. The local captures were repeated after those changes.

## Screenshots

[Input](screenshots/01-input.png) · [Live analysis](screenshots/02-live.png) · [Mixed synthetic](screenshots/03-mixed.png) · [Evidence and impact](screenshots/04-evidence.png) · [Crowded synthetic](screenshots/05-crowded.png) · [Narrow synthetic](screenshots/06-narrow.png)
