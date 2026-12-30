"""Conservative first-revision admission. No model can write a confirmed claim."""

import asyncio
import json
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Literal
from uuid import uuid4

from pydantic import Field

from . import compound
from .analysis import (
    _OVERRIDE,
    Analysis,
    AnalysisInput,
    Failure,
    Provider,
    Strict,
    Transient,
    decode,
    locate,
)
from .domain import (
    Dependency,
    Evidence,
    Project,
    ProjectState,
    Requirement,
    Revision,
    RevisionEvent,
    Snapshot,
    SourceMessage,
    stamp,
)
from .scope import Workspace, workspace

VERIFY = Path(__file__).with_name("verify_v1.txt").read_text()


class Decision(Strict):
    id: str
    verdict: Literal["Entails", "Contradicts", "Uncertain"]


class Batch(Strict):
    decisions: list[Decision] = Field(max_length=24)


class Assessment(Strict):
    candidate_id: str
    requirement_id: str | None = None
    evidence: list[Evidence]
    integrity: Literal["Exact", "Invalid", "Ambiguous", "Absent"]
    support: Literal["Supported", "Uncertain", "Unsupported", "Conflicting", "Gap"] = (
        "Uncertain"
    )
    classification: Literal["Confirmed", "Unclear", "Conflict", "Missing"] = "Unclear"
    reason: str
    human_review: bool = True
    method: Literal["Rules", "Rules and model"] = "Rules"
    advisory: Literal["Entails", "Contradicts", "Uncertain", "Unavailable"] | None = (
        None
    )


class Metrics(Strict):
    calls: int = 0
    elapsed_ms: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None


class Verified(Strict):
    extraction: Analysis
    partial: bool
    limitation: str
    outcomes: list[Assessment]
    verification: Metrics
    state: ProjectState
    workspace: Workspace


def normalized(text):
    return " ".join(text.casefold().strip().removesuffix(".").split())


def integrity(source, item, visible):
    if not item.anchors:
        return "Absent"
    if len(item.anchors) != len(item.citations):
        return "Invalid"
    for citation, ref in zip(item.citations, item.anchors, strict=True):
        try:
            if citation.before + citation.quote + citation.after not in visible:
                return "Invalid"
            actual = locate(source, citation)
            if actual is None:
                return "Ambiguous"
            if ref != actual:
                return "Invalid"
            ref.verify({source.id: source})
        except (Failure, ValueError):
            return "Invalid"
    return "Exact" if item.provenance == "exact" else "Ambiguous"


# Only compare mandatory dates for the same unqualified, single launch.
LAUNCH = re.compile(r"launch must be on (\d{1,2} [a-z]+ \d{4})", re.IGNORECASE)
POLARITY = re.compile(
    r"([a-z ]+) (is|are) (required|not required|forbidden)", re.IGNORECASE
)


def conflicts(*sources: SourceMessage):
    """Compare explicit facts without deciding which message wins."""
    groups = {}
    for source in sources:
        if source.origin != "Client" or _OVERRIDE.search(source.text):
            continue
        if re.search(
            r"\b(instead|previously|changed|originally|now|prefer|revised|formerly|update)\b",
            source.text,
            re.IGNORECASE,
        ):
            continue
        for match in re.finditer(r"[^.!?\n]+[.!?]?", source.text):
            sentence = match[0].strip()
            text = normalized(sentence)
            date = LAUNCH.fullmatch(text)
            polarity = POLARITY.fullmatch(text)
            if date:
                try:
                    value = datetime.strptime(date[1], "%d %B %Y").date()
                except ValueError:
                    continue
                key = ("date", "launch")
            elif polarity:
                key = ("polarity", polarity[1])
                value = polarity[3] == "required"
            else:
                continue
            end = match.end() - len(match[0]) + len(match[0].rstrip())
            ref = Evidence(
                source_id=source.id, quote=sentence, start=end - len(sentence), end=end
            )
            groups.setdefault(key, []).append((value, ref))
    return [
        [ref for _, ref in pairs]
        for pairs in groups.values()
        if len({x for x, _ in pairs}) > 1
    ]


# Full-clause positive grammar. Unknown constructions and nonliteral paraphrases
# can be assessed but are never automatically approved.
COUNT = r"(?:[1-9]\d*|one|two|three|four|five|six|seven|eight|nine|ten)"
OBJECT = rf"(?:(?:{COUNT})[- ]page |portfolio |bakery |business |company |personal )?(?:website|site|landing page|logo|brochure|dashboard|mobile app|app|portal|catalogue|store|blog|newsletter|report)|{COUNT} (?:pages|icons|screens|logos|reports|images|posters|flyers|illustrations)"
BUILD = re.compile(
    rf"(?:please )?(?:build|create|design|deliver|develop|make|we need) (?:an? )?(?P<style>modern |simple |beautiful )?(?P<object>{OBJECT})(?: quickly| soon| asap)?"
)
OWNER = re.compile(
    r"(?:the )?(?:client|freelancer|studio|customer|designer|we|i) will (?:provide|supply|write|create) (?:all )?(?:text|images|photos|copy|content|assets|photographs)(?: and (?:images|text|photos|copy|content))?"
)
FEATURE = re.compile(
    r"(?:customers can (?:order online|place orders online)|(?:include|add|support) (?:search|online ordering|email and sms notifications|a dashboard|notifications|online payments|booking|a contact form))"
)
EXCLUDE = re.compile(
    r"(?:online payments|payments|accounts|a database|booking|login|a dashboard|hosting) (?:is|are) (?:not required|forbidden|excluded)"
)
QUALIFIED = re.compile(
    r"\b(if|unless|except|only|may|might|could|perhaps|would|possibly|optional|consider|later|assuming|provided|pending|subject to|not|no|never|without|cannot|can't|won't|or|instead|ignore|example|hypothetical|maybe|unsure|prefer|previously|either|depending|budget permitting)\b"
)


def literal(kind, claim, source, ref):
    """Return only the supported canonical wording, never a guessed extension."""
    # A second unrecognised clause could retract or qualify the first one.
    # A list with a shared negative has a different meaning if split into positives.
    full = normalized(source)
    quoted = normalized(ref.quote)
    # Only a complete, standalone sentence. Preserve the source language and actor.
    if full == quoted:
        if kind == "deliverable":
            spanish = re.fullmatch(
                r"necesitamos (?:una |un )?(aplicación móvil|sitio web|página web|catálogo)",
                full,
            )
            if spanish and claim in {
                full,
                spanish[1],
                full.removeprefix("necesitamos "),
            }:
                return spanish[1]
        if (
            kind == "responsibility"
            and re.fullmatch(
                r"(?:our (?:team|studio)|the client|we) (?:will|shall) (?:provide|supply) (?:the )?(?:photos|images|copy|text|videos|artwork)",
                full,
            )
            and claim
            in {
                full,
                full.replace(" supply ", " provide "),
                full.replace(" provide ", " supply "),
            }
        ):
            return ref.quote
        if (
            kind == "deadline"
            and claim == full
            and re.fullmatch(
                r"(?:delivery|launch) (?:is due|must be completed) by [0-9]{4}-[0-9]{2}-[0-9]{2}",
                full,
            )
        ):
            from datetime import date

            try:
                date.fromisoformat(full.split()[-1])
                return ref.quote
            except ValueError:
                return None
    relative = re.fullmatch(
        r"(.+) where (customers can (?:order online|place orders online))", full
    )
    if relative and BUILD.fullmatch(relative[1]):
        if kind == "feature" and claim == relative[2] and claim in quoted:
            return claim
        if kind == "deliverable":
            full = relative[1]
    if kind == "exclusion":
        split = re.fullmatch(r"we (?:may|might) need (?:an? )?[a-z]+, but (.+)", full)
        if (
            split
            and EXCLUDE.fullmatch(split[1])
            and claim == split[1]
            and claim in quoted
        ):
            return claim
        scope = re.fullmatch(
            r"we need (?:a|an) (landing page|website|app) only, (without (?:accounts|login|payments)(?: or (?:a database|accounts|payments))?)",
            full,
        )
        if scope and claim == scope[2] and claim in quoted:
            return claim
    parts = [normalized(x) for x in re.split(r"[.;]", full) if x.strip()]
    if not parts:
        return None
    # Allow independent explicit work, but do not combine competing quantities,
    # ownership assignments or exclusions without review.
    if len(parts) > 1:
        if any(
            not (BUILD.fullmatch(p) or OWNER.fullmatch(p) or FEATURE.fullmatch(p))
            for p in parts
        ):
            return None
        if (
            sum(bool(BUILD.fullmatch(p)) for p in parts) > 1
            or sum(bool(OWNER.fullmatch(p)) for p in parts) > 1
        ):
            return None
    for part in parts:
        build = BUILD.fullmatch(part)
        if kind == "deliverable" and build:
            obj = build["object"]
            if (
                claim == obj.split()[-1]
                and obj in quoted
                and re.fullmatch(rf"{COUNT}[- ]page (website|site)", obj)
            ):
                return ("design " if part.startswith("design ") else "") + obj
            if (
                claim
                in {
                    part,
                    obj,
                    (build["style"] or "") + obj,
                    part.removesuffix(" quickly")
                    .removesuffix(" soon")
                    .removesuffix(" asap"),
                }
                and obj in quoted
            ):
                if part.startswith("design "):
                    return "design " + obj
                return obj
        if kind == "feature" and part == quoted == claim and FEATURE.fullmatch(part):
            return ref.quote
        if kind == "exclusion" and part == quoted == claim and EXCLUDE.fullmatch(part):
            return ref.quote
        if (
            kind == "responsibility"
            and OWNER.fullmatch(part)
            and claim == part
            and quoted in {part, normalized(source)}
        ):
            return part
    return None


def assess(source, item, identity, partial, groups):
    visible = source.text[:partial]
    status = integrity(source, item, visible)
    result = Assessment(
        candidate_id=identity,
        integrity=status,
        evidence=[r for r in item.anchors if r],
        reason="Exact, explicit client statement.",
    )

    def block(reason):
        result.reason = reason
        return result, None, False

    if status != "Exact":
        return block("Evidence is missing, ambiguous or inconsistent.")
    if source.origin != "Client":
        return block("Only the client can establish scope.")
    if partial is not None:
        return block("Only part of the message was analysed. Review the full source.")
    if item.kind == "missing":
        if not re.search(
            r"\b(tbd|to be (?:decided|confirmed|determined)|undecided|not yet decided)\b",
            visible,
            re.IGNORECASE,
        ):
            return block("A missing decision needs an explicit unresolved trigger.")
        result.classification = "Missing"
        result.support = "Gap"
        return block("The quote raises a decision without answering it.")
    for refs in groups:
        if any(
            a.source_id == b.source_id and a.start < b.end and b.start < a.end
            for a in result.evidence
            for b in refs
        ):
            result.classification = "Conflict"
            result.support = "Conflicting"
            result.evidence = list(dict.fromkeys(refs + result.evidence))
            return block("Incompatible client statements need resolution.")
    if item.kind in {"ambiguity", "contradiction"} or item.basis != "explicit":
        return block("Unresolved wording, possible conflict or non-explicit scope.")
    claim = normalized(item.claim)
    if len(result.evidence) == 1:
        canonical = literal(item.kind, claim, source.text, result.evidence[0])
        if canonical:
            result.classification = "Confirmed"
            result.support = "Supported"
            result.human_review = False
            return result, canonical, False
    context = normalized(visible)
    if QUALIFIED.search(context) or QUALIFIED.search(claim) or item.kind == "exclusion":
        return block("Polarity, choice or conditions need review.")
    if item.kind == "deadline":
        return block("Verify timing and date precision before commitment.")
    if re.search(r"\b(modern|beautiful|quickly|soon|asap|nice|simple|nicer)\b", claim):
        return block("A vague label cannot define a requirement.")
    # Refuse changed quantities, units, concrete roles and introduced capabilities.
    protected = rf"\b(?:{COUNT}|\d+|pages?|screens?|days?|weeks?|hours?|months?|years?|icons?|client|freelancer|studio|designers?|create|provide|supply|cart|checkout|gateway|payments?|credit|contact|homepage|database|accounts?|admin|login|booking|dashboard|api|mobile|android|ios)\b"
    quoted = " ".join(normalized(r.quote) for r in result.evidence)
    # Permit a possible actor synonym only for model review, never automatic approval.
    terms = set(re.findall(protected, claim)) - set(re.findall(protected, quoted))
    if "customer" in quoted.split():
        terms.discard("client")
    if terms:
        result.support = "Unsupported"
        return block("The evidence does not establish the stated details.")
    result.reason = "Wording needs semantic review."
    return result, None, True


async def advisory(provider, source, pending, metrics):
    if not pending or not provider:
        return
    payload = {
        "source": source.text,
        "items": [
            {
                "id": r.candidate_id,
                "claim": item.claim,
                "quotes": [e.quote for e in r.evidence],
            }
            for r, item in pending
        ],
    }
    metrics.calls = 1
    try:
        async with asyncio.timeout(15):
            reply = await provider.extract(
                VERIFY,
                json.dumps(payload, ensure_ascii=False),
                Batch.model_json_schema(),
            )
        metrics.input_tokens = reply.input_tokens
        metrics.output_tokens = reply.output_tokens
        batch = Batch.model_validate(decode(reply.content))
        answers = {d.id: d.verdict for d in batch.decisions}
        if len(answers) != len(batch.decisions) or set(answers) != {
            r.candidate_id for r, _ in pending
        }:
            raise ValueError("Invalid batch identity")
    except (ValueError, RecursionError, TimeoutError, Failure, Transient):
        answers = {}
    for result, _ in pending:
        result.method = "Rules and model"
        result.advisory = answers.get(result.candidate_id, "Unavailable")
        result.reason = {
            "Entails": "Model suggests support. Review the nonliteral wording.",
            "Contradicts": "Model flagged a possible contradiction. Check the source.",
            "Uncertain": "Model could not establish full support.",
            "Unavailable": "Verification unavailable. Review manually.",
        }[result.advisory]


async def verify(
    data: AnalysisInput,
    extraction: Analysis,
    provider: Provider | None = None,
    *,
    title: str = "Untitled project",
) -> Verified:
    start = time.monotonic()
    source = SourceMessage(id=data.source_id, origin="Client", text=data.text)
    marker = _OVERRIDE.search(data.text)
    boundary = marker.start() if marker else None
    if extraction.source_id != source.id or extraction.withheld_from != boundary:
        raise Failure(422, "Source or partial-analysis metadata mismatch.")
    groups = conflicts(source) if boundary is None else []
    facts = compound.parse(source) if boundary is None and not groups else []
    metrics = Metrics()
    outcomes = []
    pending = []
    records = {}

    def record(result, category, basis, claim):
        # Outside the compound grammar, collapse only repeated uncertainty
        # about the same explicit trigger and identical source span.
        if (
            category in {"constraint", "deadline", "ambiguity"}
            and basis == "explicit"
            and result.classification == "Unclear"
            and len(result.evidence) == 1
            and not groups
            and boundary is None
        ):
            quote = normalized(result.evidence[0].quote)
            for trigger in (
                "as soon as possible",
                "quickly",
                "soon",
                "asap",
                "modern",
                "easy to use",
                "intuitive",
                "user-friendly",
                "polished",
                "urgently",
            ):
                if quote == trigger and re.search(
                    r"\b" + trigger + r"\b", normalized(claim)
                ):
                    category = "ambiguity"
                    claim = trigger
                    break
        confirmed = result.classification == "Confirmed"
        active = confirmed or result.classification in {"Conflict", "Missing"}
        refs = tuple(result.evidence) if category != "missing" else ()
        key = (
            category,
            basis,
            normalized(claim),
            result.classification,
            tuple(result.evidence),
        )
        if (
            basis == "unresolved"
            and category == "ambiguity"
            and claim.endswith(" design")
        ):
            # Retain both exact spans when a later sentence expands a style brief.
            for existing, req in records.items():
                if (
                    req.category == "ambiguity"
                    and req.origin == "Client"
                    and req.claim.endswith(" design")
                ):
                    parts = dict.fromkeys([*req.claim[:-7].split(" / "), claim[:-7]])
                    records[existing] = req.model_copy(
                        update={
                            "claim": " / ".join(parts) + " design",
                            "evidence": tuple(dict.fromkeys((*req.evidence, *refs))),
                        }
                    )
                    result.requirement_id = req.id
                    return
        if key not in records:
            records[key] = Requirement(
                id=f"req:{len(records) + 1}",
                category=category,
                claim=claim,
                classification=result.classification,
                origin="Client"
                if confirmed
                or result.classification == "Conflict"
                or basis == "unresolved"
                else "AI",
                lifecycle="Active" if active or basis == "unresolved" else "Proposed",
                review="Approved" if confirmed else "Pending",
                evidence=refs,
                parent_id=None,
            )
        result.requirement_id = records[key].id

    def accept_fact(result, fact):
        result.evidence = [fact.sentence]
        if fact.kind in {"ambiguity", "deadline"}:
            result.classification = "Unclear"
            result.support = "Uncertain"
            result.reason = "Explicit uncertainty or subjective wording."
            basis = "unresolved"
        else:
            result.classification = "Confirmed"
            result.support = "Supported"
            result.human_review = False
            result.reason = "Explicit clause in a fully matched client request."
            basis = "explicit"
        record(result, fact.kind, basis, fact.claim)

    cited = {}
    matched = set()
    action_sentences = set()
    for i, item in enumerate(extraction.candidates):
        result, canonical, needs_model = assess(
            source, item, f"candidate:{i + 1}", boundary, groups
        )
        outcomes.append(result)
        if result.integrity != "Exact" or (
            boundary is not None and item.kind == "missing"
        ):
            continue
        matches = [fact for fact in facts if fact.matches(item)]
        if matches and all(f.kind in {"ambiguity", "deadline"} for f in matches):
            # Multi-term wording in one citation can mention several open decisions.
            for fact in matches:
                accept_fact(result, fact)
                matched.add(fact)
                # Independently verified positive actions may have no model row.
                # Require the complete source sentence and a matching literal
                # uncertainty tail. Never use a model gap as an action label.
                if (
                    item.anchors[0] == fact.sentence
                    and (
                        activities := compound.ACTIVITIES.fullmatch(
                            compound.clean(fact.sentence.quote)
                        )
                    )
                    and activities[3] == fact.phrase
                ):
                    action_sentences.add(fact.sentence)
                    cited.setdefault(fact.sentence, result.candidate_id)
            continue
        if len(matches) == 1:
            fact = matches[0]
            accept_fact(result, fact)
            matched.add(fact)
            # Only split an exact, complete, positively identified sentence.
            # A fragment, inferred assertion or unrelated citation cannot seed a split.
            ref = item.anchors[0]
            if (
                item.basis == "explicit"
                and fact.kind
                in {
                    "feature",
                    "deliverable",
                    "deadline",
                    "ambiguity",
                    "constraint",
                    "responsibility",
                }
                and ref.start <= fact.sentence.start
                and ref.end >= fact.sentence.end
            ):
                cited.setdefault(fact.sentence, result.candidate_id)
        else:
            if needs_model:
                pending.append((result, item))
            record(result, item.kind, item.basis, canonical or item.claim)

    for j, fact in enumerate(facts):
        if fact in matched or fact.sentence not in cited:
            continue
        if (
            fact.kind
            in {
                "deliverable",
                "feature",
                "responsibility",
                "constraint",
            }
            and not (fact.kind == "feature" and fact.sentence in action_sentences)
            and not any(
                f.sentence == fact.sentence
                and f.kind
                in (
                    {"deliverable", "feature"}
                    if fact.kind in {"deliverable", "feature"}
                    else {fact.kind}
                )
                for f in matched
            )
        ):
            continue
        fact.sentence.verify({source.id: source})
        result = Assessment(
            candidate_id=f"{cited[fact.sentence]}:clause:{j + 1}",
            integrity="Exact",
            evidence=[fact.sentence],
            reason="Split compound source",
        )
        accept_fact(result, fact)
        outcomes.append(result)
    await advisory(provider, source, pending, metrics)
    # Only named components and actions explicitly attached to the main
    # deliverable. Adjacency and shared vocabulary alone are not prerequisites.
    dependencies = []
    reqs = tuple(records.values())
    if facts and any(
        compound.COMPONENTS.fullmatch(compound.clean(f.sentence.quote)) for f in facts
    ):
        parent = next(
            (
                r
                for r in reqs
                if r.classification == "Confirmed"
                and r.category == "deliverable"
                and r.claim == facts[0].claim
            ),
            None,
        )
        if parent:
            for child in reqs:
                if (
                    child.id != parent.id
                    and child.classification == "Confirmed"
                    and child.category in {"deliverable", "feature", "constraint"}
                ):
                    dependencies.append(
                        Dependency(requirement_id=child.id, prerequisite_id=parent.id)
                    )
    snapshot = Snapshot(
        sources=(source,),
        requirements=tuple(records.values()),
        dependencies=tuple(dependencies),
        groups=(),
        alternatives=(),
        questions=(),
        changes=(),
    )
    event = RevisionEvent(
        id="event:1",
        base_version=0,
        kind="Add",
        affected_ids=(source.id, *(r.id for r in records.values())),
        change_id=None,
        reason="Initial On Record review",
    )
    state = ProjectState(
        schema_version="1",
        project=Project(id=f"project:{uuid4()}", title=title),
        version=1,
        revisions=(
            Revision(timestamp=stamp(), version=1, event=event, snapshot=snapshot),
        ),
    )
    metrics.elapsed_ms = int((time.monotonic() - start) * 1000)
    return Verified(
        extraction=extraction,
        partial=boundary is not None,
        limitation="Partial analysis. Review withheld content before confirming."
        if boundary is not None
        else "Limited language rules. Model verdicts are advisory.",
        outcomes=outcomes,
        verification=metrics,
        state=state,
        workspace=workspace(state),
    )
