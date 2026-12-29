"""Opt-in fixed synthetic cohort. Report aggregate fields, never raw sources or keys."""

import json
import sys
import time
from pathlib import Path

import httpx


def run(recheck=False):
    from app.providers import configured

    if configured().name != "groq":
        raise SystemExit("Use only with the agreed Groq configuration.")
    cases = json.loads(
        Path(__file__).with_name("evaluation").joinpath("cp11.json").read_text()
    )
    with httpx.Client(
        base_url="http://127.0.0.1:8000", trust_env=False, timeout=50
    ) as client:

        def send(path, **body):
            start = time.monotonic()
            response = client.post(path, json=body)
            data = response.json()
            print(
                path,
                response.status_code,
                round(1000 * (time.monotonic() - start)),
                data.get("usage") or data.get("extraction", {}).get("usage"),
                data.get("verification"),
                data.get("detail"),
                flush=True,
            )
            if response.status_code in (429, 401, 403, 503):
                raise SystemExit("Stop on quota or configuration failure")
            time.sleep(8)
            return data if response.is_success else None

        for name, text, expected, opens, decision, reply, change in cases:
            if recheck and name not in {
                "retail",
                "education",
                "injection",
                "membership",
                "agency",
            }:
                continue
            print(name, flush=True)
            data = send("/analyse/verified", source_id=name, text=text)
            if not data:
                continue
            state = data["state"]
            req = state["revisions"][-1]["snapshot"]["requirements"]
            refs = [a for c in data["extraction"]["candidates"] for a in c["anchors"]]
            print(
                "quotes",
                sum(
                    bool(a and text[a["start"] : a["end"]] == a["quote"]) for a in refs
                ),
                len(refs),
                [(r["classification"], r["claim"]) for r in req],
                [q["text"] for q in data["workspace"]["questions"]],
                flush=True,
            )
            if decision:
                match = next((r for r in req if decision in r["claim"].lower()), None)
                if match:
                    options = send(
                        "/scope/interpretations",
                        state=state,
                        version=state["version"],
                        target=match["id"],
                        action="explore",
                    )
                    if options:
                        state = options["state"]
                        print(
                            [
                                a["label"]
                                for a in state["revisions"][-1]["snapshot"][
                                    "alternatives"
                                ]
                            ]
                        )
                review = send(
                    "/scope/reply",
                    state=state,
                    version=state["version"],
                    action="analyse",
                    text=reply,
                )
                if review:
                    print(
                        "review",
                        [
                            (l["kind"], l["outcome"])
                            for l in review["state"]["revisions"][-1]["redlines"]
                        ],
                        flush=True,
                    )


if __name__ == "__main__" and sys.argv[1:] in (["--live"], ["--recheck"]):
    run(sys.argv[1] == "--recheck")
