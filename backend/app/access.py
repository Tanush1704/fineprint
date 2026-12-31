"""Deny public API use unless a trusted gateway authorises the request."""

import logging
import os
from secrets import compare_digest

from fastapi.responses import JSONResponse

logger = logging.getLogger("uvicorn.error")

LOCAL = {"localhost", "127.0.0.1", "[::1]"}
ORIGINS = {f"http://{host}:{port}" for host in LOCAL for port in (5173, 8000)}


def allowed(request):
    mode = os.getenv("FINEPRINT_MODE", "local")
    if mode != "local":
        # Environment editors may append a newline. Only normalize configuration,
        # never the untrusted incoming header. Check strength after trimming.
        key = os.getenv("FINEPRINT_GATEWAY_KEY", "").strip(" \t\r\n")
        origin = os.getenv("FINEPRINT_ORIGIN", "")
        origins = request.headers.getlist("origin")
        keys = request.headers.getlist("x-fineprint-gateway")
        # Only fixed labels and booleans may enter production logs.
        checks = {
            "gateway_mode": mode == "gateway",
            "key_configured": len(key) >= 32 and key.isascii() and key.isprintable(),
            "origin_configured": origin.startswith("https://"),
            "one_origin": len(origins) == 1,
            "origin_match": origins == [origin],
            "one_key": len(keys) == 1,
            "key_match": len(keys) == 1
            and compare_digest(keys[0].encode(), key.encode()),
        }
        if not all(checks.values()):
            logger.warning("Fineprint gateway denied checks=%s", checks)
            return False
        return True
    peer = request.client.host if request.client else ""
    local = (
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
    if not local:
        logger.warning("Fineprint gateway denied gateway_mode=False local_mode=True")
    return local


async def guard(request, call_next):
    if request.url.path != "/health" and not allowed(request):
        return JSONResponse({"detail": "Access denied."}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response
