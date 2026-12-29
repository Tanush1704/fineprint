"""Opt-in, synthetic-only live check. Inspect each expectation against actual output."""

import asyncio
import json
import sys
import time
from pathlib import Path

import httpx

from app.analysis import Failure
from app.main import app
from app.providers import configured

CASES = json.loads(
    Path(__file__).with_name("evaluation").joinpath("synthetic.json").read_text()
)


def payload(case):
    if "raw" in case:
        return case["raw"]
    text = case.get("text", "x" * case.get("repeat", 0))
    return json.dumps({"source_id": case["id"], "text": text}, ensure_ascii=False)


def check_result(case, result):
    """Independently audit each returned span against the unchanged fixture."""
    if result["status"] != "unverified" or result["source_id"] != case["id"]:
        return False
    for item in result["candidates"]:
        if item["review"] != "required" or item["provenance"] != "exact":
            return False
        for ref, citation in zip(item["anchors"], item["citations"], strict=True):
            if not ref or ref["source_id"] != case["id"]:
                return False
            start, end = ref["start"], ref["end"]
            if not 0 <= start < end <= len(case["text"]):
                return False
            if (
                case["text"][start:end] != ref["quote"]
                or ref["quote"] != citation["quote"]
            ):
                return False
    return bool(result["candidates"])


async def run():
    provider = configured()
    print(provider.name, provider.model)
    failures = []
    window = []
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        for case in CASES:
            if case["status"] == 200:
                # Reserve 5k of Groq's published 8k TPM for this short synthetic call.
                # Other providers and unknown usage keep the full-minute pause.
                if window:
                    await asyncio.sleep(21 if provider.name == "groq" else 61)
                while window:
                    now = time.monotonic()
                    window = [(t, n) for t, n in window if now - t < 61]
                    if sum(n for _, n in window) <= 3000:
                        break
                    await asyncio.sleep(61 - (now - window[0][0]))
            res = await client.post(
                "/analyse",
                content=payload(case),
                headers={"Content-Type": "application/json"},
            )
            print(case["id"], res.status_code, case["expect"], flush=True)
            if res.status_code != case["status"]:
                failures.append(case["id"])
                window.append((time.monotonic(), 8000))
                print(res.json().get("detail"))
                if res.status_code in (429, 503):
                    sys.exit(
                        "Stopped for quota or configuration. Remaining cases unverified."
                    )
            elif res.status_code == 200:
                result = res.json()
                usage = result["usage"]
                print(
                    "prompt",
                    result["prompt_version"],
                    usage,
                    "withheld_from",
                    result["withheld_from"],
                    flush=True,
                )
                tokens = (usage["input_tokens"], usage["output_tokens"])
                consumed = (
                    sum(tokens) if all(tokens) and usage["attempts"] == 1 else 8000
                )
                window.append((time.monotonic(), consumed))
                for item in result["candidates"]:
                    print(
                        item["kind"],
                        item["basis"],
                        item["claim"],
                        item["anchors"],
                        flush=True,
                    )
                if not check_result(case, result):
                    failures.append(case["id"])
    if failures:
        sys.exit(f"Endpoint, extraction or evidence failures: {failures}")
    print(
        "Endpoint checks passed. Manual review of every expectation is still required."
    )


if __name__ == "__main__":
    if sys.argv[1:] != ["--free-only"]:
        sys.exit("Verify free-only billing first, then use --free-only.")
    try:
        asyncio.run(run())
    except Failure as error:
        sys.exit(error.detail)
