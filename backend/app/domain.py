"""Version 1 domain. All nested collections are immutable tuples."""

from datetime import UTC, datetime
from graphlib import CycleError, TopologicalSorter
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

Text = Annotated[str, Field(min_length=1, pattern=r"\S")]
Index = Annotated[int, Field(strict=True, ge=0, le=2**53 - 1)]
Origin = Literal["Client", "Freelancer", "AI"]
Lifecycle = Literal["Active", "Inactive", "Proposed"]


class Record(BaseModel):
    model_config = ConfigDict(
        frozen=True, extra="forbid", revalidate_instances="always"
    )


class Project(Record):
    id: Text
    title: Text


class SourceMessage(Record):
    id: Text
    origin: Origin
    text: Text


class Evidence(Record):
    source_id: Text
    start: Index
    end: Index
    quote: Text

    def verify(self, sources: dict[str, SourceMessage]) -> SourceMessage:
        source = sources.get(self.source_id)
        if (
            not source
            or not self.start < self.end <= len(source.text)
            or source.text[self.start : self.end] != self.quote
        ):
            raise ValueError("Invalid source or exact code-point span")
        return source


class Requirement(Record):
    reconsider: bool = Field(default=False, exclude_if=lambda v: not v)
    id: Text
    category: Text
    claim: Text
    classification: Literal["Confirmed", "Unclear", "Missing", "Conflict"]
    lifecycle: Lifecycle
    origin: Origin
    review: Literal["Pending", "Approved", "Rejected"]
    evidence: tuple[Evidence, ...]
    parent_id: Text | None

    @model_validator(mode="after")
    def check_state(self) -> Self:
        if (
            self.origin == "AI"
            and self.lifecycle == "Active"
            and self.classification != "Missing"
        ):
            raise ValueError("AI suggestions await a client decision")
        if self.classification == "Confirmed":
            if (
                not self.evidence
                or self.origin != "Client"
                or self.review != "Approved"
                or self.lifecycle == "Proposed"
            ):
                raise ValueError("Confirmation requires approved client evidence")
        elif self.review == "Approved":
            raise ValueError("Approval is reserved for confirmed claims")
        if self.review == "Rejected" and self.lifecycle != "Inactive":
            raise ValueError("Rejected claims must be inactive")
        if self.classification == "Missing" and self.evidence:
            raise ValueError("Missing fields have no evidence")
        if (
            self.classification == "Unclear"
            and self.origin == "Client"
            and not self.evidence
        ):
            raise ValueError("Unclear client claims require a phrase")
        if self.classification == "Conflict" and len(set(self.evidence)) < 2:
            raise ValueError("Conflict requires distinct evidence")
        return self


class Dependency(Record):
    requirement_id: Text
    prerequisite_id: Text


class DecisionGroup(Record):
    id: Text
    requirement_id: Text
    mode: Literal["Exclusive", "Compatible", "Unknown"]


class Interpretation(Record):
    source_version: Index
    explanation: Text
    responsibilities: str
    dependencies: tuple[Text, ...]
    follow_up: tuple[Text, ...]
    # Potential dependencies are prose, never graph edges.
    further_expansion: bool = False


class Alternative(Record):
    id: Text
    group_id: Text
    label: Text
    impact: Text
    origin: Origin
    lifecycle: Lifecycle
    member_ids: tuple[Text, ...]
    details: Interpretation | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    # Sparse extensions keep older snapshots unchanged on round trip.
    preferred: bool = Field(default=False, strict=True, exclude_if=lambda v: not v)
    expanded: bool = Field(default=False, strict=True, exclude_if=lambda v: not v)


class Question(Record):
    id: Text
    version: Index
    text: Text
    group_id: Text


class ProposedChange(Record):
    id: Text
    base_version: Index
    action: Literal["Add", "Replace", "Remove"]
    target_id: Text
    candidate: Requirement | None


class RevisionEvent(Record):
    id: Text
    base_version: Index
    kind: Literal[
        "Add",
        "Clarify",
        "Propose",
        "Approve",
        "Reject",
        "Activate",
        "Deactivate",
        "Conflict",
        "Supersede",
    ]
    affected_ids: tuple[Text, ...] = Field(min_length=1)
    change_id: Text | None
    reason: Text


def require_subset(ids, known):
    if len(ids) != len(set(ids)) or not set(ids) <= set(known):
        raise ValueError("Duplicate or dangling reference")


def acyclic(edges, ids):
    graph = TopologicalSorter()
    for child, parent in edges:
        if child not in ids or parent not in ids:
            raise ValueError("Unknown endpoint")
        graph.add(child, parent)
    try:
        graph.prepare()
    except CycleError as exc:
        raise ValueError("Cycle or self reference") from exc


class Snapshot(Record):
    sources: tuple[SourceMessage, ...]
    requirements: tuple[Requirement, ...]
    dependencies: tuple[Dependency, ...]
    groups: tuple[DecisionGroup, ...]
    alternatives: tuple[Alternative, ...]
    questions: tuple[Question, ...]
    changes: tuple[ProposedChange, ...]

    def entities(self):
        return (
            *self.sources,
            *self.requirements,
            *self.groups,
            *self.alternatives,
            *self.questions,
            *self.changes,
        )

    @model_validator(mode="after")
    def validate_graph(self) -> Self:
        ids = [item.id for item in self.entities()]
        if len(set(ids)) != len(ids):
            raise ValueError("Duplicate entity ID")
        sources = {s.id: s for s in self.sources}
        reqs = {r.id: r for r in self.requirements}
        groups = {g.id: g for g in self.groups}
        candidates = []
        for change in self.changes:
            if (change.action == "Add") != (change.target_id not in reqs):
                raise ValueError("Invalid change target")
            if change.action == "Add" and change.target_id in ids:
                raise ValueError("Reserved target")
            if (change.action == "Remove") != (change.candidate is None):
                raise ValueError("Invalid change payload")
            if change.candidate:
                candidate = change.candidate
                if (
                    candidate.id != change.target_id
                    or candidate.lifecycle != "Proposed"
                ):
                    raise ValueError("Change needs a proposed candidate for its target")
                candidates.append(candidate)
        parents = {r.id: r.parent_id for r in self.requirements}
        acyclic([(k, v) for k, v in parents.items() if v], reqs)
        for candidate in candidates:
            updated = parents | {candidate.id: candidate.parent_id}
            acyclic([(k, v) for k, v in updated.items() if v], updated)
        for r in (*self.requirements, *candidates):
            for ref in r.evidence:
                source = ref.verify(sources)
                if (
                    r.origin == "Client" or r.classification == "Conflict"
                ) and source.origin != "Client":
                    raise ValueError("Client evidence required")
        if len(set(self.dependencies)) != len(self.dependencies):
            raise ValueError("Duplicate dependency")
        acyclic(
            [(d.requirement_id, d.prerequisite_id) for d in self.dependencies], reqs
        )
        for group in self.groups:
            require_subset([group.requirement_id], reqs)
        selected = set()
        conditional = []
        for option in self.alternatives:
            require_subset([option.group_id], groups)
            require_subset(option.member_ids, reqs)
            owner = groups[option.group_id].requirement_id
            conditional.extend((member, owner) for member in option.member_ids)
            if option.preferred and option.lifecycle != "Proposed":
                raise ValueError("A preference must remain proposed")
            if option.lifecycle == "Active" and option.origin != "Client":
                raise ValueError("Suggestions cannot select themselves")
            if option.lifecycle == "Active" or option.preferred:
                if (
                    groups[option.group_id].mode == "Exclusive"
                    and option.group_id in selected
                ):
                    raise ValueError("Multiple exclusive selections")
                selected.add(option.group_id)
        if conditional:
            # An option is visually attached to its owner. A membership must
            # never make an ancestor a child of its own option.
            acyclic(conditional + [(k, v) for k, v in parents.items() if v], reqs)
            acyclic(
                conditional
                + [(d.requirement_id, d.prerequisite_id) for d in self.dependencies],
                reqs,
            )
        for question in self.questions:
            require_subset([question.group_id], groups)
        return self


def stamp():
    return datetime.now(UTC).isoformat()


class Redline(Record):
    question_id: Text | None = Field(default=None, exclude_if=lambda v: v is None)
    question_text: Text | None = Field(default=None, exclude_if=lambda v: v is None)
    id: Text
    kind: Literal[
        "Addition",
        "Clarification",
        "Amendment",
        "Removal",
        "Exclusion",
        "Contradiction",
        "Selection",
    ]
    target: Text
    category: Text
    evidence: Evidence
    options: tuple[Text, ...]
    outcome: Literal["Pending", "Accepted", "Rejected", "Held"]
    verification: Text
    direct: tuple[Text, ...]
    potential: tuple[Text, ...]


class Revision(Record):
    timestamp: str | None = Field(default=None, exclude_if=lambda v: v is None)
    reply_id: Text | None = Field(default=None, exclude_if=lambda v: v is None)
    question_version: Index | None = Field(default=None, exclude_if=lambda v: v is None)
    redlines: tuple[Redline, ...] = Field(default=(), exclude_if=lambda v: not v)
    version: Index
    event: RevisionEvent
    snapshot: Snapshot


class ProjectState(Record):
    schema_version: Literal["1"]
    project: Project
    version: Index
    revisions: tuple[Revision, ...] = Field(min_length=1)

    @model_validator(mode="after")
    def check_history(self) -> Self:
        if self.version != len(self.revisions):
            raise ValueError("Invalid head")
        seen = {self.project.id: Project}
        previous = {}
        for number, revision in enumerate(self.revisions, 1):
            event, snapshot = revision.event, revision.snapshot
            if revision.version != number or event.base_version != number - 1:
                raise ValueError("Non-contiguous history")
            if event.id in seen:
                raise ValueError("Duplicate event")
            seen[event.id] = RevisionEvent
            current = {item.id: item for item in snapshot.entities()}
            for key, item in current.items():
                if key in seen and (key not in previous or seen[key] != type(item)):
                    raise ValueError("Reused ID or changed entity type")
                seen[key] = type(item)
                if isinstance(item, Alternative) and item.details:
                    if not 1 <= item.details.source_version < number:
                        raise ValueError("Invalid interpretation source revision")
                    if item.origin == "AI" and item.lifecycle == "Active":
                        raise ValueError(
                            "Generated interpretations cannot confirm themselves"
                        )
                if isinstance(item, ProposedChange):
                    if key in previous and previous[key] != item:
                        raise ValueError("Reissue changes with a new ID")
                    if key not in previous and item.base_version != number - 1:
                        raise ValueError("Stale proposal")
            if number > 1:
                changed = {
                    key
                    for key in previous.keys() | current.keys()
                    if previous.get(key) != current.get(key)
                }
                if not changed.issubset(event.affected_ids):
                    raise ValueError("Event omits changed entities")
            for key, old in previous.items():
                new = current.get(key)
                if isinstance(old, SourceMessage) and new != old:
                    raise ValueError("Source changed or removed")
                if isinstance(old, Requirement) and new is None:
                    raise ValueError("Retain inactive requirements")
                if (
                    isinstance(old, Question)
                    and new != old
                    and new
                    and new.version <= old.version
                ):
                    raise ValueError("Question edit needs a new version")
            require_subset(event.affected_ids, current.keys() | previous.keys())
            if event.change_id is not None:
                owner = previous if event.kind in {"Approve", "Reject"} else current
                proposal = owner.get(event.change_id)
                if not isinstance(proposal, ProposedChange):
                    raise ValueError("Unknown proposal")
                if event.kind in {"Approve", "Reject"} and event.change_id in current:
                    raise ValueError("Reviewed proposal still pending")
                if event.kind == "Approve" and proposal.base_version != number - 2:
                    raise ValueError("Stale approval requires a fresh proposal")
            if revision.reply_id:
                if len({line.id for line in revision.redlines}) != len(
                    revision.redlines
                ):
                    raise ValueError("Duplicate review item")
                if revision.reply_id in previous:
                    prior = self.revisions[number - 2]
                    if prior.reply_id != revision.reply_id or len(
                        prior.redlines
                    ) != len(revision.redlines):
                        raise ValueError("Stale reply review")
                    for old, line in zip(
                        prior.redlines, revision.redlines, strict=True
                    ):
                        if old == line:
                            continue
                        if (
                            old.model_copy(update={"outcome": line.outcome}) != line
                            or old.outcome not in {"Pending", "Held"}
                            or line.outcome not in {"Accepted", "Rejected"}
                            or old.outcome == "Held"
                            and line.outcome != "Rejected"
                        ):
                            raise ValueError(
                                "Review changed evidence or bypassed a hold"
                            )
                if (
                    revision.question_version is not None
                    and not 1 <= revision.question_version < number
                ):
                    raise ValueError("Invalid question list")
                sources = {s.id: s for s in revision.snapshot.sources}
                if (
                    revision.reply_id not in sources
                    or sources[revision.reply_id].origin != "Client"
                ):
                    raise ValueError("Missing client reply")
                for line in revision.redlines:
                    if line.evidence.source_id != revision.reply_id:
                        raise ValueError("Reply mismatch")
                    line.evidence.verify(sources)
                    req_ids = {r.id for r in snapshot.requirements}
                    if (
                        line.kind not in {"Addition", "Contradiction", "Exclusion"}
                        and line.target not in req_ids
                    ):
                        raise ValueError("Missing change target")
                    require_subset((*line.direct, *line.potential), req_ids)
                    owners = {g.id: g.requirement_id for g in snapshot.groups}
                    require_subset(
                        line.options,
                        {
                            a.id
                            for a in snapshot.alternatives
                            if owners[a.group_id] == line.target
                        },
                    )
                    if (
                        bool(line.options) != (line.kind == "Selection")
                        and line.kind != "Contradiction"
                    ):
                        raise ValueError("Option mismatch")
            elif revision.redlines:
                raise ValueError("Missing reply")
            previous = current
        return self

    def append(self, revision: Revision) -> Self:
        if revision.event.base_version != self.version:
            raise ValueError("Stale base version")
        return ProjectState(
            schema_version=self.schema_version,
            project=self.project,
            version=self.version + 1,
            revisions=(*self.revisions, revision),
        )
