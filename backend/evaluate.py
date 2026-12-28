"""Opt-in, synthetic-only live check. Inspect each expectation against actual output."""

import asyncio
import json
import sys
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


async def run():
    provider = configured()
    print(provider.name, provider.model)
    failures = []
    called = False
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        for case in CASES:
            if case["status"] == 200:
                if called:
                    await asyncio.sleep(61)  # Keep calls in separate minute windows.
                called = True
            res = await client.post(
                "/analyse",
                content=payload(case),
                headers={"Content-Type": "application/json"},
            )
            print(case["id"], res.status_code, case["expect"], flush=True)
            if res.status_code != case["status"]:
                failures.append(case["id"])
                print(res.json().get("detail"))
                if res.status_code in (429, 503):
                    sys.exit(
                        "Stopped for quota or configuration. Remaining cases unverified."
                    )
            elif res.status_code == 200:
                result = res.json()
                print(result["usage"], flush=True)
                for item in result["candidates"]:
                    print(
                        item["kind"],
                        item["basis"],
                        item["claim"],
                        item["anchors"],
                        flush=True,
                    )
                if not result["candidates"]:
                    failures.append(case["id"])
    if failures:
        sys.exit(f"Endpoint failures or empty extractions: {failures}")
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
