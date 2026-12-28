# Fineprint

Clarity before commitment. TwoBrainCells · HackTheFuture Round 2.

CP-01 adds standalone domain contracts and synthetic tests. The running app still contains only a connectivity page and health API. No keys or accounts required. Tested with Node 26.13.1, npm 11.20.0, Python 3.12.10 and Git 2.54.0 on macOS.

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
(cd backend && .venv/bin/ruff check app tests contracts.py && .venv/bin/python -m pytest -q && .venv/bin/python -m pip check)
sh smoke.sh
```

For recovery use a new branch from a verified tag, for example `git switch -c recovery/cp-00 CP-00` from a clean worktree. Reinstall from locks.

Read [policy](AGENTS.md), [product](PRODUCT.md), [design](DESIGN.md), [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md) and [disclosures](docs/DISCLOSURES.md).

After changing the Pydantic contract, regenerate with `backend/.venv/bin/python backend/contracts.py` and review the TypeScript diff. See [synthetic JSON](shared/synthetic-project.json).
