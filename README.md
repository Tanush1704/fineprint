# Fineprint

Clarity before commitment. TwoBrainCells · HackTheFuture Round 2.

CP-01 adds standalone domain contracts and synthetic tests. CP-02 adds an optional backend analysis endpoint. The synthetic tree demos and local tests require no keys or accounts. Tested with Node 26.13.1, npm 11.20.0, Python 3.12.10 and Git 2.54.0 on macOS.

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

Open http://127.0.0.1:5173 and paste a request or select a labelled synthetic demo. Vite forwards health, analysis and impact requests to http://127.0.0.1:8000 during development. Static deployment routing is deferred.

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

Default is disabled. Never send confidential material. The selected external provider can receive the entire client text. If withheld_from is non-null, review everything from that Unicode code-point offset before relying on the partial result. Use synthetic inputs for evaluation. Analysis has no automatic demo fallback.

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

Options support select, deactivate and reconsider. Requirements support deactivate and activate. Pass the latest state and the revision on which the action was based. Use workspace(state, order=(question_id,)) for a manual priority override. Run `(cd backend && .venv/bin/python -m pytest tests/test_scope.py -q)` for the deterministic scenarios. No keys needed.

## CP-05 living tree

Run both servers above. The real action uses the configured backend provider. Keep personal information out of prompts. Select Willow Bakery for a synthetic mixed tree or Crowded tree for a larger example. Refresh clears the workspace.

Select a leaf with a click, Enter or Space. Use the small plus and minus circles to unfold or fold known branches. Show alternatives reveals proposed and inactive choices. Select Catalogue and Show Scope Ripple to trace recorded dependencies. Drag the canvas or use arrow keys while focused. Wheel or plus and minus zoom, Home fits and Reset returns to 100%. Drag the panel divider or focus it and use left and right arrows.

With both servers up and Google Chrome installed, run `npm --prefix frontend run e2e`. This refreshes synthetic screenshots. The live case is opt-in. Only with confirmed free quota, run `LIVE_GROQ=1 npm --prefix frontend run e2e -- --grep live` to submit one fixed synthetic request. Model results can vary. See the [verification report](docs/CP-05-VERIFICATION.md).

## CP-05.1 corrective verification

Local browser checks write under frontend/test-results. With both servers running and verified free quota, run one representative case using `CORRECTION_CASE=school npm --prefix frontend run e2e -- --grep "live correction school"`. The other synthetic case is clinic. The client regression reads REVIEW_REQUEST privately from the environment and requires CORRECTION_CASE=client. Keep client text and captures out of Git. [Results and known limits](docs/CP-05.1-VERIFICATION.md).

## CP-06 editable brief

Open a synthetic example or analyse a request. Use Document to read and edit the full brief. The same pencil controls appear in the Tree inspector. Enter saves an item, Escape cancels. Open Checklist to copy confirmed deliverables separately. Copy questions takes all prioritised questions and Copy client message takes up to three. Clipboard access requires browser permission. Copy your work before leaving the project or refreshing.

Run `npm --prefix frontend run e2e -- --grep-invert live` with both servers up for offline browser checks. With a free-only provider configuration and available quota, `LIVE_BRIEF=1 npm --prefix frontend run e2e -- --grep "live analysis to edit"` submits one synthetic portal request. [Verification and browser captures](docs/CP-06-VERIFICATION.md).

## CP-07 Split View

Select an open decision and choose **Explore interpretations** in Evidence. This sends the decision, its wording and selected confirmed context to the configured backend provider. **Other interpretation** works without AI. Prefer, set aside or reconsider an option in the inspector. The brief includes current preferences under pending work.

With both servers running, use `npm --prefix frontend run e2e -- --grep-invert live` for local checks. With free quota available, `SPLIT_CASE=Florist npm --prefix frontend run e2e -- --grep "live split Florist"` exercises analysis and generation. Substitute School in both positions for certificates. Each live check consumes quota and checks for multiple options in these specific examples. Fresh captures go to frontend/test-results. See [results and checkpoint screenshots](docs/CP-07-VERIFICATION.md).

## CP-08 Redline

Paste a reply beneath the tree and select **Review reply**. Redact confidential material before submitting. Analysis can send the reply and relevant scope to your configured provider. For numbered answers, use one answer per line and select the version shown with the original clarification questions. If you do not know which list was used, ask for a self-contained answer.

Open **Redline** in the inspector to review material changes, inspect Scope Ripple or choose an earlier revision. Held changes need clarification. **Restore** creates a new version.

For a local check, open Willow Bakery and enter “We choose WhatsApp ordering.” Review the downstream impact and approve or reject. This explicit selection works without a model. Run `npm --prefix frontend run e2e -- --grep-invert live` for offline Chrome regressions. Only with free quota available, `LIVE_REDLINE=1 npm --prefix frontend run e2e -- --grep "live synthetic Redline"` exercises the synthetic florist conversation. Outputs can vary. [Verification and screenshots](docs/CP-08-VERIFICATION.md).

## CP-09 · Projects and recovery

Open [Projects](http://127.0.0.1:5173/#projects) in the same browser profile and origin each time. Start with **New project**, paste the request and optionally name it. A blank title uses confirmed scope where available. Synthetic demos are labelled. Search, rename, duplicate and delete from the list, ordered by recent updates. Deletion and clearing all projects require confirmation.

Wait for **Saved locally** before closing. A storage failure leaves the current tab usable. Retry or download a JSON backup before leaving. On a cross-tab conflict, keep a backup of the unsaved work and reopen the latest version. There is no automatic merge. Both development servers are required to reconstruct saved projects. Reopening, importing and exporting require no AI calls.

**Export** offers four clipboard actions, Markdown and browser print. Choose Save as PDF in the print dialog. The brief follows the selected revision and omits evidence quotations by default. Scope wording itself can still contain client language. Review before sharing. The JSON backup always contains the full current history, original conversations, preferences and reply draft. Use **Projects → Import backup** for version 1 files up to 4 MiB. A duplicate ID requires confirmation to import a separate copy.

IndexedDB is local to this origin and profile. Fineprint does not encrypt it. Clearing browser data, eviction or closing a private session can remove projects. Store backups securely. Local deletion leaves downloaded files untouched. AI actions send relevant text to the configured external provider. Redact secrets first.

Run `npm --prefix frontend run e2e -- --grep-invert live` with both servers running. The synthetic browser suite includes an isolated Chrome restart. [Verification and screenshots](docs/CP-09-VERIFICATION.md).

## CP-10 workspace review

The [official Round 2 schedule](https://wecodecoders.in/events/hackthefuture) runs from 28 December 2026 at 10:00 IST to **31 December 2026 at 10:00 IST**. Finish before that cutoff.

Paste a request and choose **Analyse request**, or open a labelled synthetic demo. Select a leaf to inspect evidence. Use **Why?** for context, copy one or all eligible questions, then paste a reply and review material changes. Switch to Document for the full brief and use Export for a file or print. On a narrow screen, Escape closes the inspector.

See [CP-10 verification and screenshots](docs/CP-10-VERIFICATION.md). With both servers running, use `cd frontend && npm run e2e -- --grep-invert live` for the offline Chrome suite.

## CP-11 local verification

Review the [results](docs/CP-11-VERIFICATION.md), [requirements matrix](docs/CP-11-TRACEABILITY.md) and [five-minute test](docs/CP-11-USER-TEST.md). Keep the development stack private. Follow the [gateway and privacy checklist](docs/CP-11-SECURITY.md) before enabling inference for reviewers. Public hosting is pending.
