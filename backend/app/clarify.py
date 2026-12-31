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
DATE = re.compile(r"(?:\d{1,2} [a-z]+|[a-z]+ \d{1,2})(?:,? \d{4})?")
LAUNCH = re.compile(r"(?:the )?launch(?: date)? (?:is |must be )?(?:on )?(.+)")


def calendar_date(value):
    if not DATE.fullmatch(value):
        return None
    words = value.replace(",", "").split()
    month, day = words[:2] if words[0].isalpha() else words[1::-1]
    year = words[2] if len(words) == 3 else None
    for fmt in ("%B", "%b"):
        try:
            # Leap year validates yearless 29 February without assigning a year.
            parsed = datetime.strptime(
                f"{day} {month} {year or '2000'}", f"%d {fmt} %Y"
            )
            return parsed.day, parsed.month, year
        except ValueError:
            continue
    return None


def date_topic(r, prompt):
    return r.category == "deadline" or (
        r.category == "contradiction"
        and r.classification == "Conflict"
        and "launch date" in key(prompt)
        and all("launch" in key(e.quote) for e in r.evidence)
    )


def resolve_date(r, value, prompt, title):
    launch = "launch" in key(prompt + " " + r.claim)
    if launch:
        project = re.escape(key(title))
        prefix = rf"(?:(?:the )?(?:confirmed )?launch date(?: for (?:the )?{project}(?: website| site| app)?)? (?:is|will be|is confirmed for) |(?:we will |we'll )?launch (?:on )?)"
        value = re.sub("^" + prefix, "", value)
    value = re.sub(r"^(?:please )?(?:use |we choose |go with |on )", "", value)
    by = value.startswith("by ")
    value = value.removeprefix("by ")
    chosen = calendar_date(value)
    if not chosen:
        return None
    options = set()
    if r.classification == "Conflict" and launch:
        for ref in r.evidence:
            m = LAUNCH.fullmatch(key(ref.quote))
            option = calendar_date(m[1]) if m else None
            if not option:
                options.clear()
                break
            options.add(option)
    selection = len(options) > 1 and chosen in options and not by
    if not chosen[2] and not selection:
        return None
    label = "Launch date" if launch else "Deadline"
    wording = re.sub(r"[a-z]+", lambda m: m[0].capitalize(), value)
    return Answer(
        label + " · " + ("by " if by else "") + wording,
        "deadline",
        "Accepted" if selection else "Pending",
    )


def guidance(r, prompt):
    question = key(prompt)
    if date_topic(r, prompt):
        choices = []
        for ref in r.evidence:
            m = LAUNCH.fullmatch(key(ref.quote))
            if m and calendar_date(m[1]):
                choices.append(m[1].title())
        if len(choices) == 2:
            return f"Choose {choices[0]} or {choices[1]}, or give a new date including the year."
        return "Give one date with a day, month and year, for example 15 January 2027."
    if "strict limit" in question:
        return "Please specify a limit or estimate, or give the revised amount in the same currency."
    if "design" in question:
        return "Please specify a visual preference, such as less text or monochrome."
    if "copy" in question or r.category == "responsibility":
        return "Name who will do the work, for example ‘I will’ or ‘the freelancer’."
    if "payment" in question:
        return "Name a payment method, for example cash on delivery or card."
    if "confirmation" in question:
        return "Choose how to send confirmations, for example email or SMS."
    if "(1) yes" in question:
        return "Reply with 1 to include, 2 to defer or 3 to exclude."
    return f"State the client’s choice for {r.claim[:70]} in one sentence."


SHORT = re.compile(
    r"(?:yes|no|[12]|3|option \d+|[₹$£€]?\d[\d,]*|strict(?: limit)?|flexible(?: estimate)?|not sure(?: yet)?|maybe|unsure|undecided|later|ok|i don't know|tbd|either|not yet|defer|exclude)"
)


def interpret(r, text, prompt, title=""):
    """Interpret only answers grounded in this revision's active question."""
    value = key(text)
    subject = key(r.claim)
    if "?" in text or r.classification not in {"Unclear", "Missing", "Conflict"}:
        return None
    if date_topic(r, prompt):
        return resolve_date(r, value, prompt, title)
    if r.classification == "Conflict":
        return None
    if (
        r.category == "responsibility"
        and "who will write" in key(prompt)
        and "website copy" in key(prompt)
    ):
        owner = value.replace("’", "'")
        if owner in {
            "me",
            "i will",
            "i'll write it",
            "i will write it",
            "we will",
            "we'll write it",
            "the client",
            "client",
        }:
            return Answer(
                "Client will write the website copy", "responsibility", "Pending"
            )
        if owner in {"you", "you will", "freelancer", "the freelancer"}:
            return Answer(
                "Freelancer will write the website copy", "responsibility", "Pending"
            )
    if (
        "order confirmation" in subject
        and "confirmation" in key(prompt)
        and value in {"email", "by email", "sms", "text message", "whatsapp"}
    ):
        return Answer(
            "Order confirmation by " + value.removeprefix("by "), "feature", "Pending"
        )
    if not value:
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
