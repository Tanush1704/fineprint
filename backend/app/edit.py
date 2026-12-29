"""Stateless brief edits. Only the caller's current validated revision can advance."""

import re
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

from .domain import ProjectState, Requirement, Revision, RevisionEvent, Text, stamp
from .scope import Graph, Workspace, workspace


class Edit(BaseModel, extra="forbid"):
    state: ProjectState
    version: int = Field(strict=True, ge=1)
    claim: Text = Field(max_length=500)
    target: Text | None = None
    category: (
        Literal[
            "deliverable",
            "feature",
            "constraint",
            "responsibility",
            "deadline",
            "exclusion",
            "overview",
        ]
        | None
    ) = None


class Updated(BaseModel):
    state: ProjectState
    workspace: Workspace
    changed_id: str
    effect: Literal["Editorial", "Material", "Addition"]


class Stale(ValueError):
    pass


def formatting(text):
    # Only simple prose can gain a terminal full stop. Keep technical names,
    # units, internal punctuation, quantities and negation exact.
    text = re.sub(r" +", " ", text.strip())
    if re.fullmatch(r"[A-Za-z]{2,}(?: [a-z]{2,})*\.?", text):
        text = text.removesuffix(".")
        if (
            re.match(
                r"^(?:we|the|client|customers|website|portal|online|app|design|build|create|include|provide|supply)\b",
                text,
                re.IGNORECASE,
            )
            and text[1].islower()
        ):
            text = text[0].lower() + text[1:]
    return text


def revise(edit: Edit) -> Updated:
    state = edit.state
    if edit.version != state.version or any(
        l.outcome == "Pending" for l in state.revisions[-1].redlines
    ):
        raise Stale()
    graph = Graph(state)
    snap = graph.snap
    claim = edit.claim.strip()
    if len(claim.splitlines()) != 1 or any(ord(c) < 32 for c in claim):
        raise ValueError("Use one line")
    previous = graph.reqs.get(edit.target)
    if edit.target is not None:
        if not previous or not graph.eligible(previous.id) or edit.category is not None:
            raise ValueError("Invalid edit target")
        if previous.claim == claim:
            raise ValueError("Unchanged")
        effect = (
            "Editorial"
            if formatting(previous.claim) == formatting(claim)
            else "Material"
        )
    else:
        if not edit.category:
            raise ValueError("Missing category")
        effect = "Addition"
    if effect == "Editorial":
        updated = previous.model_copy(update={"claim": claim})
    else:
        updated = Requirement(
            id=previous.id if previous else "req:" + str(uuid4()),
            category=previous.category if previous else edit.category,
            claim=claim,
            origin="Freelancer",
            classification="Unclear",
            review="Pending",
            lifecycle="Proposed",
            evidence=(),
            parent_id=previous.parent_id if previous else None,
        )
    requirements = tuple(
        updated if r.id == updated.id else r for r in snap.requirements
    )
    if not previous:
        requirements += (updated,)
    revision = Revision(
        timestamp=stamp(),
        version=state.version + 1,
        snapshot=snap.model_copy(update={"requirements": requirements}),
        event=RevisionEvent(
            id="edit:" + str(uuid4()),
            base_version=state.version,
            kind="Clarify" if effect == "Editorial" else "Propose",
            affected_ids=(updated.id,),
            change_id=None,
            reason=f"{effect} brief edit",
        ),
    )
    head = state.append(revision)
    return Updated(
        state=head, workspace=workspace(head), changed_id=updated.id, effect=effect
    )
