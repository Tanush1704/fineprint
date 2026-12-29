"""Server-only adapters. No provider URL or credential comes from the caller."""

import json
import os
import time
from collections import deque
from pathlib import Path

import httpx

from .analysis import Completion, Failure, Provider, Transient

ENV = Path(__file__).resolve().parents[1] / ".env"


def provider_schema(schema):
    # Inline this acyclic contract and keep portable structural constraints.
    # Local Pydantic validation still enforces all length, pattern and cross-field rules.
    def inline(node):
        if "$ref" in node:
            return inline(schema["$defs"][node["$ref"].split("/")[-1]])
        result = {
            key: node[key]
            for key in ("type", "required", "additionalProperties", "enum")
            if key in node
        }
        if "const" in node:
            result["enum"] = [node["const"]]
        if "properties" in node:
            result["properties"] = {k: inline(v) for k, v in node["properties"].items()}
        if "items" in node:
            result["items"] = inline(node["items"])
        return result

    return inline(schema)


# Count each outbound attempt, including verifier calls and retries.
attempts = deque()


def reserve_attempt():
    if os.getenv("FINEPRINT_MODE", "local") == "local":
        return
    now = time.monotonic()
    while attempts and now - attempts[0] >= 86400:
        attempts.popleft()
    if len(attempts) >= 40 or sum(now - t < 60 for t in attempts) >= 6:
        raise Failure(429, "Inference budget reached. Try later or use manual review.")
    attempts.append(now)


class Remote:
    def __init__(self, key: str):
        self._key = key

    async def extract(self, instructions: str, text: str, schema: dict) -> Completion:
        reserve_attempt()
        payload = json.dumps({"client_text": text}, ensure_ascii=False)
        headers, body = self.request(instructions, payload, provider_schema(schema))
        try:
            async with (
                httpx.AsyncClient(timeout=12, trust_env=False) as client,
                client.stream("POST", self.url, headers=headers, json=body) as response,
            ):
                status = response.status_code
                if status in (408, 500, 502, 503, 504):
                    raise Transient()
                if status == 429:
                    raise Failure(
                        429, "Provider limit reached. Wait or check free quota."
                    )
                if status in (401, 403):
                    raise Failure(503, "Check the server API key and model access.")
                if status != 200:
                    raise Failure(
                        502,
                        "Provider rejected analysis. Check model and request limits.",
                    )
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(raw) + len(chunk) > 131072:
                        raise ValueError()
                    raw.extend(chunk)
                return self.parse(json.loads(raw))
        except httpx.TimeoutException:
            raise TimeoutError() from None
        except httpx.TransportError:
            raise Transient() from None
        except (
            ValueError,
            TypeError,
            KeyError,
            IndexError,
            AttributeError,
            RecursionError,
            httpx.DecodingError,
        ):
            raise Failure(
                502, "Incomplete or invalid response. Review manually or retry."
            ) from None


class Groq(Remote):
    name = "groq"
    model = "openai/gpt-oss-120b"
    url = "https://api.groq.com/openai/v1/chat/completions"

    def request(self, system, user, schema):
        return {"Authorization": f"Bearer {self._key}"}, {
            "model": self.model,
            "max_completion_tokens": 3072,
            "reasoning_effort": "low",
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "fineprint_extraction",
                    "strict": True,
                    "schema": schema,
                },
            },
        }

    def parse(self, data):
        choice = data["choices"][0]
        if choice["finish_reason"] != "stop":
            raise ValueError()
        usage = data.get("usage") or {}
        return Completion(
            content=choice["message"]["content"],
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
        )


class Gemini(Remote):
    name = "gemini"
    model = "gemini-3.1-flash-lite"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def request(self, system, user, schema):
        return {"x-goog-api-key": self._key}, {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": schema,
                "maxOutputTokens": 3072,
            },
        }

    def parse(self, data):
        choice = data["candidates"][0]
        if choice["finishReason"] != "STOP":
            raise ValueError()
        usage = data.get("usageMetadata") or {}
        return Completion(
            content="".join(
                p["text"] for p in choice["content"]["parts"] if not p.get("thought")
            ),
            input_tokens=usage.get("promptTokenCount"),
            output_tokens=usage.get("candidatesTokenCount"),
        )


def configured() -> Provider:
    settings = {}
    if ENV.is_file():
        for line in ENV.read_text().splitlines():
            key, _, value = line.partition("=")
            if key in {"FINEPRINT_PROVIDER", "GROQ_API_KEY", "GEMINI_API_KEY"}:
                settings[key] = value.strip()
    name = os.getenv(
        "FINEPRINT_PROVIDER", settings.get("FINEPRINT_PROVIDER", "disabled")
    )
    adapter = {"groq": Groq, "gemini": Gemini}.get(name)
    if adapter:
        field = name.upper() + "_API_KEY"
        key = os.getenv(field, settings.get(field, "")).strip()
        if (
            key
            and key.isascii()
            and key.isprintable()
            and not any(c.isspace() for c in key)
        ):
            return adapter(key)
    raise Failure(
        503, "Analysis disabled. Configure a free provider and key on the server."
    )
