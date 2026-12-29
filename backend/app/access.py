"""Deny public API use unless a trusted gateway authorises the request."""

import os
from secrets import compare_digest

from fastapi.responses import JSONResponse

LOCAL = {"localhost", "127.0.0.1", "[::1]"}
ORIGINS = {f"http://{host}:{port}" for host in LOCAL for port in (5173, 8000)}


def allowed(request):
    if os.getenv("FINEPRINT_MODE", "local") != "local":
        key = os.getenv("FINEPRINT_GATEWAY_KEY", "")
        origin = os.getenv("FINEPRINT_ORIGIN", "")
        return (
            os.getenv("FINEPRINT_MODE") == "gateway"
            and len(key) >= 32
            and key.isascii()
            and origin.startswith("https://")
            and request.headers.getlist("origin") == [origin]
            and compare_digest(
                request.headers.get("x-fineprint-gateway", "").encode(), key.encode()
            )
        )
    peer = request.client.host if request.client else ""
    return (
        peer in {"127.0.0.1", "::1", "testclient"}
        and request.url.hostname
        in {"localhost", "127.0.0.1", "::1", "test", "testserver"}
        and (
            not request.headers.getlist("origin")
            or (
                len(request.headers.getlist("origin")) == 1
                and request.headers["origin"] in ORIGINS
            )
        )
    )


async def guard(request, call_next):
    if request.url.path != "/health" and not allowed(request):
        return JSONResponse({"detail": "Access denied."}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response
