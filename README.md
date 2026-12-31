# fineprint.

**Turn a client request into a project brief you can agree on.** fineprint. helps freelancers see what the client asked for, what still needs a decision, and what a later change would affect.

[Open the live app](https://fineprint-tree.vercel.app/) · [View the CP-12 release](https://github.com/Tanush1704/fineprint/tree/CP-12) · [Read the verification notes](docs/CP-11.4-VERIFICATION.md)

Built by **TwoBrainCells** for HackTheFuture Round 2.

## Try it in two minutes

Open the [live app](https://fineprint-tree.vercel.app/) and choose **Willow Bakery** under **Synthetic demos**. You can explore the example without an account, an API key or a client message.

1. **Inspect the tree.** Select a leaf to see its status and source wording in the **Evidence** panel. A client can request online ordering while leaving the payment method undecided.
2. **Explore a decision.** Use **Split View** to compare possible interpretations. **Scope Ripple** shows which related requirements may need another look.
3. **Ask the client.** Select **Why?** to see why a question matters. Copy one question or the full list.
4. **Review a reply.** In a live project, paste the client's answer and choose **Review reply**. Clear answers can advance the queue automatically. **Redline** holds material changes for approval and keeps earlier revisions available.
5. **Share the brief.** Switch to **Document** and open **Export** to copy the brief, download Markdown or print to PDF.

![Synthetic Willow Bakery project in the CP-11.3 tree workspace](docs/screenshots/cp113/workspace.png)

## Start a real project

Paste a redacted request and select **Analyse request**. The name is optional. If you leave it blank, fineprint. looks for a business or project name in the request, then falls back to a description of the work. You can rename it in **Projects**.

The tree, brief, questions and exports use the same versioned project state. The **open decisions** count tracks unresolved client decisions separately from items that need human review. Check the source passages before sharing a brief. AI can miss requirements or misinterpret a reply, even when the quotation is exact.

### Privacy and recovery

- **Storage is local.** Projects are saved in the current browser profile and site origin using IndexedDB, without application-level encryption. Wait for **Saved locally** before closing. The hosted app and localhost have separate project libraries.
- **Processing uses a server.** Opening and updating a project can send its contents to the backend for validation. Live AI actions can send requests, replies and relevant scope to Groq. Remove confidential details first.
- **Back up before switching devices.** Use **Export → Download project backup (.json)**, then **Projects → Import backup** on the other device. The backup contains original messages, revision history, preferences and the reply draft. Keep it private. Clearing browser data can remove local projects.
- **Live analysis has shared limits.** If the service is starting or quota is exhausted, keep your draft and retry later. The app never substitutes demo data for a failed analysis.

## Run locally

Use Python 3.12 and Node.js 26 with npm. The commands below assume a macOS or Linux shell.

```sh
git clone https://github.com/Tanush1704/fineprint.git
cd fineprint
npm ci --prefix frontend
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.lock
```

The synthetic demos and local tests work without provider credentials. For live analysis, create a private configuration file once from the repository root.

```sh
(umask 077 && cp -n backend/.env.example backend/.env)
```

In `backend/.env`, set `FINEPRINT_PROVIDER=groq` and assign your [Groq API key](https://console.groq.com/keys) to `GROQ_API_KEY`. Check your provider's quota and billing settings first. Keep credentials out of Git and all `VITE_` variables. Set `FINEPRINT_PROVIDER=disabled` to turn off local AI calls.

Start the backend and frontend in **separate terminals**, each starting at the repository root.

```sh
cd backend
.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

```sh
npm --prefix frontend run dev -- --host 127.0.0.1
```

Open [localhost](http://127.0.0.1:5173/). Vite forwards `/health`, `/analyse` and `/scope` to FastAPI on port 8000. Keep both servers running to reopen saved projects. Check [proxied health](http://127.0.0.1:5173/health) if the app cannot reach the backend.

## Verify changes

Run these commands from the repository root. The browser suite requires Google Chrome and both development servers. Live provider tests are opt-in.

```sh
backend/.venv/bin/python backend/contracts.py --check
(cd backend && .venv/bin/ruff check app tests && .venv/bin/python -m pytest -q)
node --test frontend/gateway/check.mjs
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run e2e
```

For a standalone startup check, stop both servers first and run `sh smoke.sh`. It uses curl and temporarily starts both services on ports 5173 and 8000.

## Production architecture

| Component | Responsibility |
| --- | --- |
| [React, TypeScript and Vite](frontend/src) | Render the workspace, save projects locally and generate exports. |
| [Vercel gateway](frontend/api/gateway.mjs) | Check the host and origin, enforce request limits with Upstash Redis and authenticate requests to Render. |
| [FastAPI on Render](backend/app) | Verify evidence, maintain scope rules, process revisions and call the configured model. |
| [Groq adapter](backend/app/providers.py) | Run live analysis with `openai/gpt-oss-120b` on the hosted app. |

The public entry point is [fineprint-tree.vercel.app](https://fineprint-tree.vercel.app/). The [gateway health check](https://fineprint-tree.vercel.app/health) and [Render health check](https://fineprint-z3re.onrender.com/health) report availability. Direct unauthenticated requests to protected backend routes are rejected. Health checks alone do not verify AI inference.

See the [Vercel routes](frontend/vercel.json), [Render configuration](render.yaml) and [security checklist](docs/CP-11-SECURITY.md) before deploying another instance.

## Project references

- [Product](PRODUCT.md) · [Design](DESIGN.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md)
- [Requirements matrix](docs/CP-11-TRACEABILITY.md) · [Evaluation](docs/CP-11-VERIFICATION.md) · [Five-minute usability test](docs/CP-11-USER-TEST.md)
- [Workspace walkthrough](docs/CP-11.3-VERIFICATION.md) · [Clarification and resolution](docs/CP-11.4-VERIFICATION.md)
- [Development policy](AGENTS.md) · [AI assistance, services and libraries](docs/DISCLOSURES.md)
