import asyncio
import time
from collections import deque

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel

from .analysis import Analysis, AnalysisInput, Failure, analyse, decode
from .on_record import Verified, verify
from .providers import configured

app = FastAPI(title="Fineprint")
MAX_BODY = 24576
# Shared budget per worker, independent of spoofable forwarding headers.
recent = deque()


class Health(BaseModel):
    status: str


@app.get("/health")
def health() -> Health:
    return Health(status="ok")


INPUT = {
    "requestBody": {
        "required": True,
        "content": {"application/json": {"schema": AnalysisInput.model_json_schema()}},
    }
}


async def initial(request: Request, response: Response):
    if (
        request.headers.get("content-type", "").split(";")[0].strip().lower()
        != "application/json"
    ):
        raise HTTPException(415, "Send application/json.")
    body = bytearray()
    try:
        async with asyncio.timeout(10):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_BODY:
                    raise HTTPException(
                        413, "Request exceeds 24 KiB. Shorten the request."
                    )
                body.extend(chunk)
        data = AnalysisInput.model_validate(decode(body.decode("utf-8")))
    except TimeoutError:
        raise HTTPException(408, "Request upload timed out.") from None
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
        return data, await analyse(data, provider), provider
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None


@app.post("/analyse", openapi_extra=INPUT)
async def analyse_request(request: Request, response: Response) -> Analysis:
    _, extraction, _ = await initial(request, response)
    return extraction


@app.post("/analyse/verified", openapi_extra=INPUT)
async def verified_request(request: Request, response: Response) -> Verified:
    data, extraction, provider = await initial(request, response)
    try:
        return await verify(data, extraction, provider)
    except Failure as exc:
        raise HTTPException(exc.status, exc.detail) from None
