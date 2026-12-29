# Fineprint

Clarity before commitment. TwoBrainCells · HackTheFuture Round 2.

CP-01 adds standalone domain contracts and synthetic tests. CP-02 adds an optional backend analysis endpoint. The connectivity page and local tests require no keys or accounts. Tested with Node 26.13.1, npm 11.20.0, Python 3.12.10 and Git 2.54.0 on macOS.

## Install from the repository root

```sh
npm ci --prefix frontend
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.lock
```

## Run in separate terminals from the root

```sh
cd backend && .venv/bin/uvicorn app.main:app --reload
```

```sh
npm --prefix frontend run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173 and expect “Fineprint API connected”. Vite forwards /health to http://127.0.0.1:8000/health during development. Static deployment routing is deferred.

## Verify

Stop both servers before the smoke test. It needs curl and free ports 5173 and 8000. It starts both processes, requests the page and proxied health endpoint, then stops them.

```sh
backend/.venv/bin/python backend/contracts.py --check
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
(cd backend && .venv/bin/ruff check app tests contracts.py evaluate.py semantic_eval.py && .venv/bin/python -m pytest -q && .venv/bin/python -m pip check)
sh smoke.sh
```

For recovery use a new branch from a verified tag, for example `git switch -c recovery/cp-00 CP-00` from a clean worktree. Reinstall from locks.

Read [policy](AGENTS.md), [product](PRODUCT.md), [design](DESIGN.md), [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md) and [disclosures](docs/DISCLOSURES.md).

After changing the Pydantic contract, regenerate with `backend/.venv/bin/python backend/contracts.py` and review the TypeScript diff. See [synthetic JSON](shared/synthetic-project.json).

## Optional analysis backend (CP-02)

Default is disabled. Never send confidential material. The selected external provider can receive the entire client text. If withheld_from is non-null, review everything from that Unicode code-point offset before relying on the partial result. Use synthetic inputs for evaluation. No frontend change or automatic fallback.

1. Use a free-only organisation without paid billing at [Groq Console](https://console.groq.com/keys). Choose Create API Key, name it Fineprint and copy it privately. Check [limits](https://console.groq.com/settings/limits) and enable Zero Data Retention in Data Controls where available. The program cannot verify your billing plan.
2. In the project root run `(umask 077 && cp -n backend/.env.example backend/.env)` once. Open backend/.env locally, set FINEPRINT_PROVIDER=groq and put the key after GROQ_API_KEY=. Use one unquoted KEY=value per line. Leave GEMINI_API_KEY blank. Environment variables override the file. Never use VITE_ variables, paste keys into chat or commit the file.
3. Alternatively select gemini and set GEMINI_API_KEY from a free-only [Google AI Studio project](https://aistudio.google.com/apikey). Free-tier content may be used for product improvement. Never enable paid billing for this task.
4. Run the backend as above. Send JSON directly to POST http://127.0.0.1:8000/analyse with body `{"source_id":"s1","text":"Build a modern website quickly."}`. Use /docs for the schema. The development proxy only serves /health. Keep this unauthenticated endpoint local.
5. Only after verifying free-only access, run `backend/.venv/bin/python backend/evaluate.py --free-only`. It calls the real adapter through the local ASGI endpoint for nine synthetic requests with per-run pacing (at least 21 seconds apart on Groq with a rolling token budget, otherwise 61 seconds) and tests three invalid inputs. Compare every printed candidate and anchor against [expected outcomes](backend/evaluation/synthetic.json). Record provider, model, omissions, invented scope, qualifiers, timings and failures. HTTP success alone is insufficient. Do not tag before live review succeeds.

No API credits from a chat subscription are assumed. To disable analysis remove the key and set FINEPRINT_PROVIDER=disabled. Revoke exposed keys at the provider.

See [CP-02 live verification](docs/CP-02-VERIFICATION.md) for measured results and prompt limitations.

## Verify an initial request

Use the same server configuration and JSON body as /analyse with POST /analyse/verified. Inspect state.revisions[0].snapshot.requirements for canonical scope, outcomes for decisions, extraction for original untrusted findings and verification for any additional model usage. Only confirmed active deliverables belong in a checklist. Check partial and extraction.withheld_from before presenting results. Keep the original response private because it contains the complete source.

From the project root run `backend/.venv/bin/python backend/semantic_eval.py` for local synthetic classification checks. To send only fixed synthetic cases to Groq, verify free-only access and available quota first, then run `backend/.venv/bin/python -u backend/semantic_eval.py --live-free-groq`. The live check spaces three end-to-end requests and one two-candidate advisory probe by 61 seconds. No model output is substituted. See [verification notes](docs/CP-03-VERIFICATION.md).

## CP-04 scope projection

POST /analyse/verified also returns workspace. Read its nodes, links, groups, open_decisions, next_question, questions, message, deliverables and exclusions from the same project revision. [Synthetic output](shared/synthetic-workspace.json) illustrates the contract. Regenerate TypeScript with the contract command above after domain or projection changes.

Within the backend, given a validated state and IDs from that project, use these pure functions.

```python
from app.scope import change_branch, ripple, workspace

view = workspace(state)
impact = ripple(state, requirement_id)
updated = change_branch(state, view.version, option_id, "select")
preview = workspace(updated)
```

Options support select, deactivate and reconsider. Requirements support deactivate and activate. Pass the latest state and the revision on which the action was based. Use workspace(state, order=(question_id,)) for a manual priority override. No HTTP mutation endpoint or persistence has been added. Run `(cd backend && .venv/bin/python -m pytest tests/test_scope.py -q)` for the deterministic scenarios. No keys needed.
