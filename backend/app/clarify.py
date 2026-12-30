"""Bounded, question-specific interpretations of literal client replies."""

import re
from dataclasses import dataclass
from datetime import datetime

from .analysis import Failure, Strict
from .scope import key, workspace


class ActiveQuestion(Strict):
    id: str
    requirement_id: str
    text: str
    version: int


def validate(cmd):
    active = cmd.question
    if not active:
        return None
    q = next((q for q in workspace(cmd.state).questions if q.id == active.id), None)
    if (
        not q
        or active.version != cmd.version
        or q.text != active.text
        or active.requirement_id != q.motivating_ids[0]
    ):
        raise Failure(409, "That question has changed. Reopen the current question.")
    return q


@dataclass(frozen=True)
class Answer:
    claim: str
    category: str
    outcome: str = "Accepted"
    partial: bool = False


MONEY = re.compile(r"([₹$£€]|inr |usd )\s*(\d[\d,]*)", re.IGNORECASE)
DESIGN = re.compile(
    r"(?:colourful|colorful|monochromatic|monochrome|black and white|less text|more whitespace|more white space|muted colours|pastel colours|larger type|larger photos|dark background|light background|navy and white|sans-serif typography)"
)
DATE = re.compile(r"(?:by |on )?(\d{1,2} [a-z]+ \d{4})")
SHORT = re.compile(
    r"(?:yes|no|[12]|3|option \d+|[₹$£€]?\d[\d,]*|strict(?: limit)?|flexible(?: estimate)?|not sure(?: yet)?|maybe|unsure|undecided|later|ok|i don't know|tbd|either|not yet|defer|exclude)"
)


def interpret(r, text, prompt):
    """Only infer context the question uniquely supplies. Never infer a budget cap."""
    prompt = prompt.removeprefix("Still open · ").removesuffix(
        " Please give one concrete choice or describe what should happen."
    )
    value = key(text)
    subject = key(r.claim)
    if "?" in text or r.classification not in {"Unclear", "Missing"}:
        return None
    if (
        "design" in key(prompt)
        and re.search(
            r"\b(design|style|premium|modern|elegant|luxurious|minimal|polished)\b",
            subject,
        )
        and DESIGN.fullmatch(value)
    ):
        return Answer("Design preference · " + text.strip().rstrip("."), "design")
    if "budget" in subject and "strict limit or a flexible estimate" in prompt:
        money = MONEY.findall(r.claim)
        if len(money) != 1:
            return None
        symbol, old = money[0]
        # Currency comes from the original message. A later bare amount must
        # itself be an exact answer, not a number inferred by the extractor.
        amounts = [
            (unit.casefold(), digits.replace(",", ""))
            for e in r.evidence
            for unit, digits in MONEY.findall(e.quote)
        ]
        if {unit for unit, _ in amounts} != {symbol.casefold()}:
            return None
        if (symbol.casefold(), old.replace(",", "")) not in amounts and not any(
            e.quote.strip().rstrip(".!").replace(",", "") == old.replace(",", "")
            for e in r.evidence
        ):
            return None
        number = re.fullmatch(r"([₹$£€]?)\s*(\d{1,12}|\d{1,3}(?:,\d{3}){1,3})", value)
        if number and number[1] in ("", symbol):
            amount = int(number[2].replace(",", ""))
            if amount:
                return Answer(
                    f"Budget {symbol}{amount:,} · limit undecided",
                    "ambiguity",
                    partial=True,
                )
        if value in {
            "flexible",
            "flexible estimate",
            "estimate",
            "a flexible estimate",
        }:
            return Answer(f"Budget {symbol}{old} · flexible estimate", "constraint")
        if value in {"strict", "strict limit", "a strict limit", "hard cap", "maximum"}:
            return Answer(
                f"Budget {symbol}{old} · strict limit", "constraint", "Pending"
            )
    if r.category == "deadline" and (match := DATE.fullmatch(value)):
        try:
            datetime.strptime(match[1], "%d %B %Y")
        except ValueError:
            return None
        return Answer("Deadline · " + text.strip(), "deadline", "Pending")
    if (
        subject.startswith("possible later: ")
        and "(1) Yes (2) Defer (3) Exclude" in prompt
    ):
        item = r.claim.split(": ", 1)[1]
        option = value.removeprefix("option ")
        if option in {"yes", "1"}:
            return Answer(item + " at launch", "feature", "Pending")
        if option in {"2", "defer", "3", "exclude", "no"}:
            when = (
                "Deferred"
                if option in {"2", "defer"}
                else "Outside launch scope"
                if option == "no"
                else "Excluded"
            )
            return Answer(when + " · " + item, "exclusion")
    if (
        prompt.startswith("Should customers be able to pay online?")
        and subject
        in {
            "online payment",
            "online payments",
        }
        and value in {"yes", "no"}
    ):
        return Answer(
            "Online payments" if value == "yes" else "No online payments",
            "feature" if value == "yes" else "exclusion",
            "Pending" if value == "yes" else "Accepted",
        )
    if (
        "pay" in prompt.lower()
        and re.search(r"\bpayments?\b", subject)
        and value
        in {
            "cash on delivery",
            "pay on delivery",
            "online",
            "card",
            "bank transfer",
            "upi",
            "cash on collection",
        }
    ):
        return Answer("Payment method · " + text.strip(), "feature", "Pending")
    if (
        prompt.startswith("Should we include ")
        and value in {"yes", "no"}
        and prompt == "Should we include " + r.claim + "?"
    ):
        return Answer(
            ("Include " if value == "yes" else "Exclude ") + r.claim,
            "feature" if value == "yes" else "exclusion",
            "Pending",
        )
    return None


def fragment(text):
    value = key(text)
    return bool(
        SHORT.fullmatch(value)
        or DESIGN.fullmatch(value)
        or DATE.fullmatch(value)
        or (
            len(value.split()) <= 3
            and not re.search(
                r"\b(add|include|need|want|use|remove|drop|exclude|change|replace|cancel|delete|provide|supply|choose|accept|please|build|require|must|should|will)\b",
                value,
            )
        )
    )
