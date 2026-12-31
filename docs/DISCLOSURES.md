# Disclosures

CP-00 used OpenAI Codex for reference review, documentation, scaffold code, local checks and Git preparation. The Round 1 proposal separately reports AI drafting and design ideation. Team responsibilities in that proposal are plans. No interviews, performance results or individual implementation credit are inferred.

Reviewed local Downloads references outside the repository on 29 December 2026
- Fineprint_TwoBrainCells submission.pdf (ten-page HackTheFuture proposal)
- Minimal Willow Bakery Decision Tree.png
- Fineprint's botanical project decision tree.png

No previous project code, third-party UI components or reference assets were bundled. React and React DOM render the connectivity page. Vite serves and builds it. TypeScript and React types check it. ESLint, @eslint/js, typescript-eslint and Vitest provide checks. FastAPI, Pydantic and Uvicorn serve health. Pytest, HTTPX and Ruff support verification. Exact resolved packages are in frontend/package-lock.json and backend/requirements.lock.

At CP-00 and CP-01 only the local GET /health API was used. No inference provider, external data service, hosting or paid dependency is enabled. The model in the proposal remains provisional. Record provider, terms, data flow, cost approval, component origin and actual contributor work when introduced.

CP-01 used OpenAI Codex for domain design, Pydantic implementation, contract generation, synthetic fixtures, verification and documentation. The TypeScript generator is local project code using Pydantic JSON Schema and the Python standard library. No new packages, external APIs, previous project code or client data were used. All examples in shared/ are synthetic test inputs.

CP-02 used OpenAI Codex for official documentation research, adapter and prompt design, implementation, synthetic cases, tests and documentation. HTTPX already in the lockfile now also handles provider HTTPS. No new SDK or paid service. The initial offline commit made no live claims. Tests use isolated HTTPX transports and synthetic data only.

- Primary candidate [Groq GPT-OSS 120B](https://console.groq.com/docs/models) supports [strict schemas](https://console.groq.com/docs/structured-outputs) and reasoning. [Free limits](https://console.groq.com/docs/rate-limits) and [data controls](https://console.groq.com/docs/your-data) must be checked per organisation. Published throughput is not measured request latency.
- Alternative [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) supports structured extraction with low latency positioning and a larger context. Check [project quotas](https://ai.google.dev/gemini-api/docs/rate-limits) and unpaid content terms before use.
- [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) offers free daily allocation but [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) does not guarantee schema matching. No Cloudflare integration.

On 29 December 2026 Codex assisted with real Groq GPT-OSS 120B calls using only the predefined synthetic dataset, rubric review, prompt revisions, the instruction override guard, evidence auditing and regression checks. [Evaluation report](CP-02-VERIFICATION.md) records limitations and development failures. Gemini remains unverified. No private key or client messages were included in the report.

CP-03 used OpenAI Codex for conservative admission rules, the structured advisory prompt, tests, synthetic evaluation labels, live Groq checks, review and documentation. No new packages or external services. The existing Groq adapter sends only eligible inputs to the optional advisory stage. All reported evaluations use synthetic data. The same assistant authored the reserved set, so it is not independent or blinded.

CP-04 used OpenAI Codex to review the team's original Round 1 submission, implement deterministic graph operations, scoring, schema generation and synthetic test scenarios, and run checks. The priority weights are from page 8. Factor mappings and the three-question copy limit are engineering choices. No new packages, external inference or model-generated scope was used by this engine.

CP-05 used OpenAI Codex for the custom SVG layout, interface, read-only API bridge, synthetic data, tests, screenshot review and documentation. The team supplied the two botanical references. Playwright Test is a development dependency for running local Chrome. Prettier was run once for formatting. One synthetic request used the existing Groq integration. [Results and screenshots](CP-05-VERIFICATION.md).

CP-05.1 used OpenAI Codex for failure tracing, extraction schemas, deterministic compound rules, decision projection, styling, fixtures, regression tests and browser review. The user provided a real request for authorised Groq testing. Its text and screenshots remain outside the repository. The school and clinic examples are synthetic inputs submitted through the same live endpoint. No new dependencies or providers.

CP-06 used OpenAI Codex for deterministic edit handling, frontend document projections, clipboard and browser tests, screenshots, documentation and the ownership wording regression. Six Groq-backed browser submissions included the previously authorised private bakery case and synthetic examples. No new packages or services. Private client captures remain outside Git.

## CP-07 · 29 December 2026

Codex assisted with the interpretation contract, prompt and validation, canonical revisions and projections, React comparison and branch controls, regression tests, browser inspection, captures and documentation. Groq openai/gpt-oss-120b supplied live analysis and proposed interpretations. The manual Willow case exercises an existing synthetic graph. Offline failure tests use controlled responses. No new runtime dependency, paid service or external project code was added. See [observations and limits](CP-07-VERIFICATION.md).

## CP-08 · 29 December 2026

Codex assisted with the reply protocol, model instructions, evidence checks, revision and restore logic, workspace controls, tests, captures and documentation. Live Groq openai/gpt-oss-120b processed a synthetic florist request, alternatives and subsequent messages. The first attempted AI selection failed validation. The corrected exact-label path is deterministic. Previously captured live results were reused for quota-limited browser checks. A separate Willow Bakery demo demonstrates recorded dependencies. No external project code, new package or paid integration was added. See [the report](CP-08-VERIFICATION.md).

## CP-09 · 29 December 2026

Codex assisted with IndexedDB transactions, project management, local validation, copy and print formatting, regression tests, screenshots and documentation. Native browser APIs and the existing toolchain were used. No dependency or paid integration was added. Groq openai/gpt-oss-120b supplied a fresh synthetic analysis. The new expansion failed the payment guard. Recovery testing separately used a manual proposal and verified CP-08 Groq alternatives. [Measured results and limits](CP-09-VERIFICATION.md).

## CP-10

Codex assisted with browser auditing, comparison to the supplied Willow reference, frontend implementation, regression tests, screenshots and documentation. No new dependencies or copied reference assets. One live Groq reply used a previously verified synthetic project. Loading, quota and rejected alternative states were exercised with controlled browser responses. [Verification details](CP-10-VERIFICATION.md).

## CP-11

Codex assisted with code review, server guards, AI instructions, regression tests, synthetic examples, manual scoring, browser verification and documentation. Groq hosted openai/gpt-oss-120b for bounded evaluation. React, Vite, TypeScript, FastAPI, Pydantic, httpx, Uvicorn, Playwright, Vitest and pytest remain in use. npm audit and a temporary pip-audit installation checked dependencies. No new runtime package. No human research or individual contribution claims. [Results and limitations](CP-11-VERIFICATION.md).

## CP-11.1

Codex investigated manual review screenshots and two supplied follow-ups, developed bounded evidence and reply rules, updated tree fitting, and ran regression and fresh local Chrome checks with Groq. No new runtime dependencies. Client material was excluded from the committed tests and documentation. [Verification](CP-11.1-VERIFICATION.md).

## CP-11.2

Codex assisted with the React and CSS redesign, SVG geometry, browser automation, recording and documentation. Inter Variable is bundled locally through @fontsource-variable/inter (OFL-1.1). Lucide React supplies interface icons (ISC). Playwright used its local FFmpeg recorder for the Chrome capture. Fresh Groq verification used a synthetic florist conversation. Visual fixtures are synthetic and do not represent human testing.

## CP-11.3

Codex assisted with frontend implementation, browser interaction tests, captures and review notes. No new dependencies. One Groq analysis of the supplied jewellery request was reused locally for viewport checks. Client text, private captures and provider payloads are excluded from Git. The published screenshots and recording use synthetic data. See [verification](CP-11.3-VERIFICATION.md).

## CP-11.4

Codex assisted with verification grammar, question ranking, contextual replies, queue UI, regression tests and documentation. Two fresh Groq extractions of the supplied request and local replays were used. Test answers were scripted. No new libraries or external services. See [verification](CP-11.4-VERIFICATION.md).

### CP-11.4 project naming patch

Codex assisted with a local title fallback and regression tests. The frontend reads the initial request and verified deliverable from the existing response. Naming adds no provider calls or dependencies. Manual titles and saved projects retain their names.

### CP-12 gateway repair

Codex assisted with production diagnostics, configuration whitespace handling and Redis reservation refunds. Authentication diagnostics record only fixed check names and booleans. The gateway releases only its own AI reservation on explicit backend access denial. The per-client request limit remains charged. No new services or libraries.

### Branding patch

Codex updated the wordmark and browser title and adapted the existing Lucide GitFork geometry for the transparent favicon. The SVG includes the Lucide ISC notice.

### Launch date resolution

Codex assisted with contextual date and short-answer handling, gateway quota accounting and Chrome checks on the existing Willow Bakery demo. The gateway first submits contextual answers to a provider-disabled route. Only a request that needs inference proceeds to the AI reservation step. No new external service or dependency.
