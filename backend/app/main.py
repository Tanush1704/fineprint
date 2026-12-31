import asyncio
import time
from collections import deque

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from . import split
from .access import guard
from .analysis import Analysis, AnalysisInput, Failure, analyse, decode
from .domain import ProjectState, Text
from .edit import Edit, Stale, Updated, revise
from .on_record import Verified, verify
from .providers import configured
from .scope import Ripple, ripple

app = FastAPI(title="Fineprint", openapi_url=None)
app.middleware("http")(guard)
MAX_BODY = 24576
# Shared budget per worker, independent of spoofable forwarding headers.
recent = deque()


class Health(BaseModel):
    status: str


@app.get("/health")
def health() -> Health:
    return Health(status="ok")


class ProjectInput(AnalysisInput):
    title: Text = "Untitled project"


INPUT = {
    "requestBody": {
        "required": True,
        "content": {"application/json": {"schema": AnalysisInput.model_json_schema()}},
    }
}


async def read_body(request: Request, limit: int):
    if (
        request.headers.get("content-type", "").split(";")[0].strip().lower()
        != "application/json"
    ):
        raise HTTPException(415, "Send application/json.")
    body = bytearray()
    try:
        async with asyncio.timeout(10):
            async for chunk in request.stream():
                if len(body) + len(chunk) > limit:
                    raise HTTPException(413, "Request too large. Shorten the request.")
                body.extend(chunk)
        return body
    except TimeoutError:
        raise HTTPException(408, "Request upload timed out.") from None


async def initial(request: Request, response: Response, model=AnalysisInput):
    body = await read_body(request, MAX_BODY)
    try:
        data = model.model_validate(decode(body.decode("utf-8")))
        if isinstance(data, ProjectInput) and len(data.title) > 80:
            raise HTTPException(422, "Keep the project title under 81 characters.")
    except (ValueError, RecursionError):
        raise HTTPException(
            422, "Provide a valid source_id and 1–4000 nonblank text characters."
        ) from None
    try:
        provider = configured()
        now = time.monotonic()
        while recent and now - recent[0] >= 60:
            recent.popleft()
        if len(recent) >= 10:
            raise HTTPException(429, "Local request limit reached. Wait one minute.")
        recent.append(now)
        response.headers["Cache-Control"] = "no-store"
        return (
            data,
            await analyse(data, provider, atomic=isinstance(data, ProjectInput)),
            provider,
        )
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None


@app.post("/analyse", openapi_extra=INPUT)
async def analyse_request(request: Request, response: Response) -> Analysis:
    _, extraction, _ = await initial(request, response)
    return extraction


@app.post(
    "/analyse/verified",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": ProjectInput.model_json_schema()}
            },
        }
    },
)
async def verified_request(request: Request, response: Response) -> Verified:
    data, extraction, provider = await initial(request, response, ProjectInput)
    try:
        return await verify(data, extraction, provider, title=data.title)
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None


class RippleInput(BaseModel, extra="forbid"):
    state: ProjectState
    changed_id: Text


@app.post("/scope/ripple")
async def scope_ripple(request: Request, response: Response) -> Ripple:
    """Read-only projection. Never persist or promote user-submitted claims."""
    body = await read_body(request, 1024 * 1024)
    response.headers["Cache-Control"] = "no-store"
    try:
        payload = RippleInput.model_validate_json(body)
        return ripple(payload.state, payload.changed_id)
    except (ValueError, RecursionError):
        raise HTTPException(
            422, "Check the project revision and requirement."
        ) from None


@app.post("/scope/edit")
async def edit_brief(request: Request, response: Response) -> Updated:
    response.headers["Cache-Control"] = "no-store"
    body = await read_body(request, 1024 * 1024)
    try:
        decode(body.decode("utf-8"))
        edit = Edit.model_validate_json(body)
        return revise(edit)
    except Stale:
        raise HTTPException(409, "The brief has changed. Reopen this edit.") from None
    except (ValueError, RecursionError):
        raise HTTPException(
            422,
            "Check the selected item and enter a changed, nonblank line of up to 500 characters.",
        ) from None


exploring = set()


def split_provider():
    now = time.monotonic()
    while recent and now - recent[0] >= 60:
        recent.popleft()
    if len(recent) >= 10:
        raise Failure(429, "Local request limit reached. Wait one minute.")
    recent.append(now)
    return configured()


@app.post("/scope/interpretations")
async def interpretations(request: Request, response: Response) -> split.Result:
    response.headers["Cache-Control"] = "no-store"
    body = await read_body(request, 1024 * 1024)
    try:
        decode(body.decode("utf-8"))
        cmd = split.Command.model_validate_json(body)
        key = (cmd.state.project.id, cmd.version, cmd.target)
        if key in exploring:
            raise HTTPException(409, "This decision is already being explored.")
        exploring.add(key)
        try:
            return await split.apply(cmd, split_provider)
        finally:
            exploring.discard(key)
    except split.AttemptFailure as exc:
        return JSONResponse(
            status_code=exc.status,
            headers={"Cache-Control": "no-store"},
            content={
                "detail": exc.detail,
                "usage": exc.usage.model_dump() if exc.usage else None,
            },
        )
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None
    except (ValueError, RecursionError):
        raise HTTPException(
            422, "Check the decision, revision and proposal wording."
        ) from None


def require_reservation():
    # No provider can be constructed on the deterministic gateway path.
    raise Failure(428, "AI reservation required.")


@app.post("/scope/reply-local")
@app.post("/scope/reply")
async def reply(request: Request, response: Response):
    from . import redline
    from .scope import workspace

    response.headers["Cache-Control"] = "no-store"
    raw = await read_body(request, 4 * 1024 * 1024)
    try:
        decode(raw.decode("utf-8"))
        cmd = redline.Command.model_validate_json(raw)
        key = (cmd.state.project.id, cmd.version, "reply")
        if key in exploring:
            raise Failure(409, "Reply already being processed.")
        exploring.add(key)
        try:
            factory = (
                require_reservation
                if request.url.path == "/scope/reply-local"
                else split_provider
            )
            state, usage = await redline.process(cmd, factory)
            return {"state": state, "workspace": workspace(state), "usage": usage}
        finally:
            exploring.discard(key)
    except split.AttemptFailure as exc:
        return JSONResponse(
            status_code=exc.status,
            headers={"Cache-Control": "no-store"},
            content={
                "detail": exc.detail,
                "usage": exc.usage.model_dump() if exc.usage else None,
            },
        )
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None
    except (ValueError, RecursionError):
        raise HTTPException(422, "Check the reply and project revision.") from None


@app.post("/scope/open")
async def open_project(request: Request, response: Response):
    """Validate local storage and portable files identically. No model or server storage."""
    from .portable import project_view

    response.headers["Cache-Control"] = "no-store"
    raw = await read_body(request, 4 * 1024 * 1024)
    try:
        decode(raw.decode("utf-8"))
        return project_view(raw)
    except (ValueError, RecursionError, KeyError, IndexError, OverflowError):
        raise HTTPException(
            422,
            "Invalid or incompatible Fineprint backup. Check the version and evidence.",
        ) from None
