# Disclosures

CP-00 used OpenAI Codex for reference review, documentation, scaffold code, local checks and Git preparation. The Round 1 proposal separately reports AI drafting and design ideation. Team responsibilities in that proposal are plans. No interviews, performance results or individual implementation credit are inferred.

Reviewed local Downloads references outside the repository on 29 December 2026
- Fineprint_TwoBrainCells submission.pdf (ten-page HackTheFuture proposal)
- Minimal Willow Bakery Decision Tree.png
- Fineprint's botanical project decision tree.png

No previous project code, third-party UI components or reference assets were bundled. React and React DOM render the connectivity page. Vite serves and builds it. TypeScript and React types check it. ESLint, @eslint/js, typescript-eslint and Vitest provide checks. FastAPI, Pydantic and Uvicorn serve health. Pytest, HTTPX and Ruff support verification. Exact resolved packages are in frontend/package-lock.json and backend/requirements.lock.

Only the local GET /health API is used. No inference provider, external data service, hosting or paid dependency is enabled. The model in the proposal remains provisional. Record provider, terms, data flow, cost approval, component origin and actual contributor work when introduced.

CP-01 used OpenAI Codex for domain design, Pydantic implementation, contract generation, synthetic fixtures, verification and documentation. The TypeScript generator is local project code using Pydantic JSON Schema and the Python standard library. No new packages, external APIs, previous project code or client data were used. All examples in shared/ are synthetic test inputs.
