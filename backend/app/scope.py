"""Read-only graph views and append-only branch operations for validated projects."""

import re
from collections import defaultdict, deque
from typing import Literal

from pydantic import Field

from .analysis import _OVERRIDE
from .domain import (
    Alternative,
    DecisionGroup,
    Project,
    ProjectState,
    Record,
    Requirement,
    Revision,
    RevisionEvent,
    Snapshot,
    stamp,
)


class TreeNode(Record):
    id: str
    parent_id: str | None
    child_ids: tuple[str, ...]
    kind: Literal["Project", "Category", "Requirement", "Alternative"]
    label: str
    requirement: Requirement | None
    option: Alternative | None
    expansion: Literal["Leaf", "Unexpanded", "Expanded"]
    available: bool
    outdated: bool = Field(default=False, exclude_if=lambda v: not v)


class Link(Record):
    source: str
    target: str
    relation: Literal["Prerequisite", "Conditional", "Hierarchy"]
    option_id: str | None


class ChoiceImpact(Record):
    option_id: str
    description: str
    relevant_ids: tuple[str, ...]
    pruned_ids: tuple[str, ...]


class RankedQuestion(Record):
    id: str
    text: str
    motivating_ids: tuple[str, ...]
    downstream_ids: tuple[str, ...]
    dependent_decisions: int
    choices: tuple[ChoiceImpact, ...]
    scope: int
    dependency: int
    deadline: int
    rework: int
    score: int
    reason: str


class OpenDecision(Record):
    text: str
    requirement_ids: tuple[str, ...]


class Workspace(Record):
    project: Project
    version: int
    root_id: str
    nodes: tuple[TreeNode, ...]
    groups: tuple[DecisionGroup, ...]
    links: tuple[Link, ...]
    open_decisions: int
    decisions: tuple[OpenDecision, ...]
    next_question: RankedQuestion | None
    questions: tuple[RankedQuestion, ...]
    message: str
    deliverables: tuple[Requirement, ...]
    exclusions: tuple[Requirement, ...]
    partial: bool


class Effect(Record):
    id: str
    distance: int
    certainty: Literal["Dependency", "Possible"]
    via: tuple[Link, ...]


class Ripple(Record):
    changed_id: str
    direct: tuple[Effect, ...]
    indirect: tuple[Effect, ...]
    unaffected: tuple[str, ...]
    reconsider: tuple[str, ...]
    irrelevant_questions: tuple[str, ...]
    reconsider_options: tuple[str, ...]


def change_branch(
    state: ProjectState, base_version: int, target: str, action: str
) -> ProjectState:
    """A preference is local planning intent. It never changes who confirmed a fact."""
    if type(base_version) is not int or state.version != base_version:
        raise ValueError("Stale version")
    snap = state.revisions[-1].snapshot
    reqs = {r.id: r for r in snap.requirements}
    opts = {a.id: a for a in snap.alternatives}
    groups = {g.id: g for g in snap.groups}
    if target in opts:
        option = opts[target]
        if not Graph(state).eligible(groups[option.group_id].requirement_id):
            raise ValueError("Inactive decision branch")
        group = groups[option.group_id]
        if option.lifecycle == "Active":
            raise ValueError("Client choice changes require review")
        if (
            action == "select"
            and option.lifecycle == "Proposed"
            and not option.preferred
        ):
            if group.mode == "Exclusive":
                for other in snap.alternatives:
                    if other.id == target or other.group_id != group.id:
                        continue
                    if other.lifecycle == "Active":
                        raise ValueError("Client choice changes require review")
                    opts[other.id] = other.model_copy(
                        update={"lifecycle": "Inactive", "preferred": False}
                    )
            opts[target] = option.model_copy(
                update={"lifecycle": "Proposed", "preferred": True}
            )
        elif action == "deactivate" and option.lifecycle == "Proposed":
            opts[target] = option.model_copy(
                update={"lifecycle": "Inactive", "preferred": False}
            )
        elif action == "reconsider" and option.lifecycle == "Inactive":
            opts[target] = option.model_copy(update={"lifecycle": "Proposed"})
        else:
            raise ValueError("Invalid option transition")
    elif target in reqs:
        req = reqs[target]
        if action == "deactivate" and req.lifecycle != "Inactive":
            lifecycle = "Inactive"
        elif (
            action == "activate"
            and req.lifecycle == "Inactive"
            and req.review != "Rejected"
        ):
            # Restore only the last recorded lifecycle. Never infer approval.
            lifecycle = next(
                (
                    r.lifecycle
                    for rev in reversed(state.revisions[:-1])
                    for r in rev.snapshot.requirements
                    if r.id == target and r.lifecycle != "Inactive"
                ),
                None,
            )
            if lifecycle is None:
                raise ValueError("No prior branch to restore")
        else:
            raise ValueError("Invalid branch transition")
        reqs[target] = req.model_copy(update={"lifecycle": lifecycle})
    else:
        raise ValueError("Unknown branch")
    updated = Snapshot.model_validate(
        snap.model_copy(
            update={
                "requirements": tuple(reqs.values()),
                "alternatives": tuple(opts.values()),
            }
        )
    )
    entities = reqs | opts
    changed = tuple(
        x.id for x in (*snap.requirements, *snap.alternatives) if x != entities[x.id]
    )
    version = base_version + 1
    occupied = (
        {x.id for rev in state.revisions for x in rev.snapshot.entities()}
        | {state.project.id}
        | {rev.event.id for rev in state.revisions}
    )
    event_id = f"scope:{version}"
    while event_id in occupied:
        event_id += "_"
    kind = {
        "select": "Propose",
        "deactivate": "Deactivate",
        "activate": "Activate",
        "reconsider": "Propose",
    }[action]
    event = RevisionEvent(
        id=event_id,
        base_version=base_version,
        kind=kind,
        affected_ids=changed,
        change_id=None,
        reason=f"Workspace action: {action} {target}",
    )
    return state.append(
        Revision(timestamp=stamp(), version=version, event=event, snapshot=updated)
    )


def key(text):
    return " ".join(text.casefold().strip().rstrip("?.!").split())


def subject(text):
    return re.sub(
        r"\b(?:are|is) (?:not required|excluded|forbidden|required)$", "", key(text)
    ).strip()


class Graph:
    """Edges point from the prerequisite to its dependents. Membership is OR within
    one decision group and AND across distinct groups."""

    def __init__(self, state):
        self.state = state
        snap = state.revisions[-1].snapshot
        self.snap = snap
        self.reqs = {r.id: r for r in snap.requirements}
        self.groups = {g.id: g for g in snap.groups}
        self.options = {a.id: a for a in snap.alternatives}
        self.parents = defaultdict(list)
        self.edges = defaultdict(list)
        self.members = defaultdict(lambda: defaultdict(list))
        quarantined = {
            r.reply_id
            for r in state.revisions
            if r.reply_id
            and not r.redlines
            and r.event.reason == "Instruction override detected · reply quarantined"
        }
        self.partial = any(
            _OVERRIDE.search(s.text) for s in snap.sources if s.id not in quarantined
        )
        for r in snap.requirements:
            if r.parent_id:
                self.link(r.parent_id, r.id, "Hierarchy")
        for d in snap.dependencies:
            self.link(d.prerequisite_id, d.requirement_id, "Prerequisite")
        for a in snap.alternatives:
            for member in a.member_ids:
                self.members[member][a.group_id].append(a)
                self.link(
                    self.groups[a.group_id].requirement_id, member, "Conditional", a.id
                )

    def link(self, source, target, relation, option=None):
        edge = Link(source=source, target=target, relation=relation, option_id=option)
        self.edges[source].append(edge)
        self.parents[target].append(edge)

    def eligible(self, rid, *, questions=False, potential=False, removed=None):
        todo = [rid]
        seen = set()
        while todo:
            node = todo.pop()
            if node in seen:
                continue
            seen.add(node)
            r = self.reqs[node]
            if node == removed or r.lifecycle == "Inactive":
                return False
            if (
                node != rid
                and questions
                and (r.classification != "Confirmed" or r.category == "exclusion")
            ):
                return False
            if (
                potential
                and r.category == "exclusion"
                and r.classification == "Confirmed"
            ):
                return False
            for options in self.members[node].values():
                if potential:
                    if all(a.lifecycle == "Inactive" for a in options):
                        return False
                    continue
                if not any(
                    a.lifecycle == "Active"
                    and self.reqs[self.groups[a.group_id].requirement_id].classification
                    == "Confirmed"
                    for a in options
                ):
                    return False
            for edge in self.parents[node]:
                if edge.relation == "Prerequisite" and not (questions or potential):
                    continue
                if edge.relation == "Hierarchy" and questions:
                    # A visual parent alone cannot impose a prerequisite.
                    if not self.eligible(edge.source, removed=removed):
                        return False
                    continue
                todo.append(edge.source)
        return True

    def choices(self, ids, downstream):
        # Compare only known members. Never create or simulate new project states.
        impacts = []
        for group in self.groups.values():
            if group.requirement_id not in ids:
                continue
            options = [
                a
                for a in self.options.values()
                if a.group_id == group.id and a.lifecycle != "Inactive"
            ]
            branches = {}
            for option in options:
                reachable = set()
                for member in option.member_ids:
                    if self.reqs[member].lifecycle == "Inactive":
                        continue
                    reachable.add(member)
                    reachable.update(self.paths(member, scoring=True)[0])
                branches[option.id] = reachable & downstream
            union = set().union(*branches.values())
            for option in options:
                relevant = branches[option.id]
                pruned = union - relevant if group.mode == "Exclusive" else set()
                impacts.append(
                    ChoiceImpact(
                        option_id=option.id,
                        description=option.impact,
                        relevant_ids=tuple(sorted(relevant)),
                        pruned_ids=tuple(sorted(pruned)),
                    )
                )
        return tuple(impacts)

    def paths(self, start, scoring=False):
        # Shortest distance, plus all incoming causes even at shared descendants.
        distances = {start: 0}
        via = defaultdict(list)
        queue = deque([start])
        while queue:
            node = queue.popleft()
            for edge in self.edges[node]:
                if edge.target == start:
                    continue
                if scoring and (
                    edge.relation == "Hierarchy"
                    or self.reqs[edge.target].lifecycle == "Inactive"
                    or edge.option_id
                    and self.options[edge.option_id].lifecycle == "Inactive"
                ):
                    continue
                via[edge.target].append(edge)
                if edge.target not in distances:
                    distances[edge.target] = distances[node] + 1
                    queue.append(edge.target)
        distances.pop(start)
        return distances, via


def prompt_for(r):
    # Only ask about an existing decision. Never turn an unverified AI assertion
    # or an implementation guess into a new client commitment.
    label = " ".join(r.claim.split()).rstrip(".?")
    if r.origin == "Freelancer" and r.lifecycle == "Proposed":
        return f"Could you confirm the proposed {r.category} “{label}”?"
    if r.classification == "Conflict":
        if r.category in {"deadline", "contradiction"} and all(
            "launch" in e.quote.lower() for e in r.evidence
        ):
            return "Which launch date should we use?"
        first, second = (e.quote.strip().rstrip(".?") for e in r.evidence[:2])
        if len(first) + len(second) <= 145:
            return f"Which should we follow, “{first}” or “{second}”?"
        return f"Could you resolve the conflicting instructions about “{label[:70]}”?"
    if r.category == "exclusion":
        return None
    if r.origin == "AI" and any(
        re.search(
            r"\b(might|may|could|if|unless|not required|without)\b",
            e.quote,
            re.IGNORECASE,
        )
        for e in r.evidence
    ):
        return None
    if (
        r.origin == "Client"
        or r.classification == "Missing"
        or r.category == "ambiguity"
    ):
        trigger = key(label)
        if trigger.startswith("possible later: "):
            return f"Should we include {label.split(': ', 1)[1]} at launch? (1) Yes (2) Defer (3) Exclude"
        if "budget" in trigger or re.search(r"[₹$£€]\s*\d", label):
            amount = re.search(r"(?:[₹$£€]|INR |USD )\s*[0-9,]+", label, re.IGNORECASE)
            value = amount[0] if amount else "the budget"
            if "limit undecided" in trigger:
                return f"For the revised budget of {value}, should we use a strict limit or a flexible estimate?"
            return f"Is {value} a strict limit or a flexible estimate?"
        if re.search(r"\bpayments?\b", trigger) and not trigger.startswith(
            ("we might", "we may", "i may", "i might")
        ):
            if trigger in {"online payments", "online payment"}:
                return "Should customers be able to pay online?"
            return "How should customers pay, for example on delivery or online?"
        if trigger in {
            "online ordering",
            "order method",
            "ordering method",
            "ordering methods",
        }:
            return (
                "Should customers complete checkout on the site or submit an enquiry?"
            )
        if re.search(
            r"\b(design|premium|minimal|luxurious|elegant|modern|polished)\b", trigger
        ):
            return "Which visual direction should guide the design, for example monochrome or colourful?"
        if r.category == "deadline" and "end of" in trigger:
            return f"Which exact date and year should we use for “{label}”?"
    if r.category in {"ambiguity", "deadline"}:
        trigger = key(label)
        if r.category == "deadline" and re.search(r"\d", trigger):
            # A concrete date awaiting human review is not an unanswered question.
            return None
        if trigger.startswith("budget "):
            return f"Is “{label}” a target or a firm spending limit?"
        tentative = re.fullmatch(
            r"(?:we|i) (?:might|may) (?:need|want) (.+?)(?: later)?", trigger
        )
        if tentative:
            return (
                f"Should we include {tentative[1]} at launch, defer it or leave it out?"
            )
        if trigger == "easy to use" or trigger == "intuitive":
            return "Which tasks should feel easiest for users?"
        if any(
            re.search(r"\b(not sure|unsure|undecided) about\b", e.quote, re.IGNORECASE)
            for e in r.evidence
        ):
            return f"Should we include {label[:90]}?"
        if "launch date" in trigger:
            return "When should the project launch?"
        if re.search(r"\b(soon|quickly|asap|deadline|timing)\b", trigger):
            return "What date should we plan for?"
        if re.search(r"\b(modern|nicer|style|design|polished)\b", trigger):
            return "What should the design look like? A reference would help."
    if r.origin == "AI" and r.category != "ambiguity" and r.classification != "Missing":
        return None
    if r.classification == "Missing":
        if r.category == "responsibility":
            return f"Who will handle “{label[:90]}”?"
        return f"Could you clarify “{label[:90]}”?"
    if r.category == "responsibility":
        return f"Who should provide {label[:80]}, and when?"
    return f"What should be included for “{label[:80]}” at launch, and what can wait?"


def rank(graph, removed=None):
    if graph.partial:
        return (), ()
    resolved = {
        subject(r.claim)
        for r in graph.reqs.values()
        if r.classification == "Confirmed" and graph.eligible(r.id, removed=removed)
    }
    exclusions = set()
    for req in graph.reqs.values():
        if (
            req.classification == "Confirmed"
            and req.category == "exclusion"
            and graph.eligible(req.id, removed=removed)
        ):
            excluded = re.sub(r"^(?:without|no) ", "", subject(req.claim))
            exclusions.update(
                re.sub(r"^(?:a|an|the) ", "", part)
                for part in re.split(r" (?:or|and) ", excluded)
            )
    by_req = defaultdict(list)
    answered = set()
    for q in graph.snap.questions:
        rid = graph.groups[q.group_id].requirement_id
        if graph.reqs[rid].classification == "Confirmed" and graph.eligible(
            rid, removed=removed
        ):
            answered.add(key(q.text))
        by_req[rid].append(q)
    grouped = {}
    open_keys = {}
    potential = defaultdict(set)
    used_ids = {q.id for q in graph.snap.questions}
    for rid, r in graph.reqs.items():
        if r.classification == "Confirmed" or not graph.eligible(
            rid, potential=True, removed=removed
        ):
            continue
        if r.classification != "Conflict" and (
            subject(r.claim) in resolved
            or r.category == "exclusion"
            or re.sub(r"^(?:a|an|the) ", "", subject(r.claim)) in exclusions
        ):
            continue
        # A saved question for older wording cannot describe a replacement.
        saved = (
            []
            if r.origin == "Freelancer" and r.lifecycle == "Proposed"
            else by_req[rid]
        )
        choices = [(q.id, q.text) for q in saved]
        if not saved:
            generated = "ask:" + rid
            while generated in used_ids:
                generated += "_"
            used_ids.add(generated)
            choices = [(generated, prompt_for(r))]
        for qid, text in choices:
            if text and any(
                line.target == rid
                and line.outcome == "Held"
                and line.verification.startswith("Answer unclear")
                for line in graph.state.revisions[-1].redlines
            ):
                text = f"Still open · {text} Please give one concrete choice or describe what should happen."
            if text and key(text) in answered and r.classification != "Conflict":
                continue
            if not text:
                continue
            text = " ".join(text.split())
            potential[rid].add(key(text))
            if not graph.eligible(rid, removed=removed):
                continue
            _, members = open_keys.setdefault(key(text), (text, []))
            if rid not in members:
                members.append(rid)
            if not graph.eligible(rid, questions=True, removed=removed):
                continue
            group = grouped.setdefault(key(text), (qid, text, []))
            if rid not in group[2]:
                group[2].append(rid)
    ranked = []
    for qid, text, ids in grouped.values():
        downstream = set()
        for rid in ids:
            distances, _ = graph.paths(rid, scoring=True)
            downstream.update(
                n for n in distances if n in potential and potential[n] - {key(text)}
            )
        downstream.difference_update(ids)
        roots = [graph.reqs[i] for i in ids]
        conflict = any(r.classification == "Conflict" for r in roots)
        consequential = any(
            r.category
            in {"deliverable", "feature", "scope", "constraint", "responsibility"}
            or re.search(r"\b(budget|payment|payments|ordering)\b", key(r.claim))
            for r in roots
        )
        scope = 2 if conflict or consequential or downstream else 1
        breadth = len(set().union(*(potential[n] for n in downstream)) - {key(text)})
        dependency = min(2, breadth)
        deadline = (
            2
            if any(r.category == "deadline" for r in roots)
            or re.search(r"\b(date|deadline|when)\b", key(text))
            else int(any(graph.reqs[i].category == "deadline" for i in downstream))
        )
        rework = 2 if conflict or downstream or consequential else 1
        score = 3 * scope + 2 * dependency + 2 * deadline + rework
        reason = f"Clarifies {roots[0].claim[:70]}"
        if downstream:
            reason += f" and may resolve or remove {breadth} dependent decision" + (
                "s" if breadth != 1 else ""
            )
        ranked.append(
            RankedQuestion(
                id=qid,
                text=text,
                motivating_ids=tuple(ids),
                downstream_ids=tuple(sorted(downstream)),
                dependent_decisions=breadth,
                choices=graph.choices(ids, downstream),
                scope=scope,
                dependency=dependency,
                deadline=deadline,
                rework=rework,
                score=score,
                reason=reason + ".",
            )
        )
    ranked.sort(key=lambda q: (-q.score, -q.dependent_decisions, q.id))
    return tuple(ranked), tuple(
        OpenDecision(text=text, requirement_ids=tuple(ids))
        for text, ids in open_keys.values()
    )


def area(r):
    """View-only headings. No hierarchy edges or new scope facts."""
    label = key(r.claim)
    if r.category == "deliverable":
        return "Deliverables"
    if r.category == "responsibility":
        return "Content & ownership"
    if r.category == "deadline" or re.search(
        r"\b(deadline|launch|timing|delivery date)\b", label
    ):
        return "Schedule"
    if r.category == "design" or re.search(
        r"\b(design|style|modern|usability|easy to use|intuitive|user friendly|appearance)\b",
        label,
    ):
        return "Design & usability"
    if re.search(r"\b(orders?|ordering|payments?|checkout|buy|cart)\b", label):
        return "Orders & payments"
    if re.search(r"\b(book|booking|appointments?|reserve|reservations?)\b", label):
        return "Bookings"
    if re.search(
        r"\b(browse|search|view|read|explore|filter|compare|download)\b", label
    ):
        return "Finding content"
    if r.category == "exclusion":
        return "Out of scope"
    return None


def display_label(r):
    label = r.claim
    if r.classification == "Unclear" and r.origin == "Client":
        possible = re.fullmatch(
            r"(?:we|i) (?:might|may) (?:need|want) (.+?)(?: later)?", key(label)
        )
        if possible:
            label = possible[1] + " (possible)"
    if r.classification == "Confirmed":
        if r.category == "deliverable":
            item = re.fullmatch(
                r"add (?:an? )?([a-z ]+ (?:form|page|dashboard|portal)) instead[.]?",
                label,
                re.IGNORECASE,
            )
            if item:
                label = item[1]
        if r.category == "deadline":
            label = re.sub(
                r"^the (launch|delivery|release) date is ",
                r"\1 · ",
                label,
                flags=re.IGNORECASE,
            )
        if r.category == "feature":
            label = re.sub(r"^let['’]s use (?:a )?", "", label, flags=re.IGNORECASE)
            label = re.sub(
                r"^(?:actually, )?(?:we['’]ve|we have|i['’]ve|i have) decided to (accept|include|support|add) ",
                r"\1 ",
                label,
                flags=re.IGNORECASE,
            )
            label = re.sub(r"^[a-z]+ can ", "", label)
        if r.category == "responsibility":
            label = re.sub(
                r"^(?:i|we)(?:['’]ll| will) ",
                "client will ",
                label,
                flags=re.IGNORECASE,
            )
            label = re.sub(
                r"^(we|i|client|the client) will (provide|supply) (?:the )?",
                "Client supplies ",
                label,
            )
    return label[:1].upper() + label[1:]


def interpretation_context(graph, rid):
    """Only source-backed scope relevant to this decision enters the prompt."""
    r = graph.reqs.get(rid)
    if not r or not graph.eligible(rid):
        return None
    adjacent = {edge.source for edge in graph.parents[rid]} | {
        edge.target for edge in graph.edges[rid]
    }
    features = [
        x
        for x in graph.reqs.values()
        if x.category == "feature"
        and x.classification == "Confirmed"
        and graph.eligible(x.id)
    ]
    # Limit broad project context to the main user activities.
    adjacent.update(x.id for x in features[:4])
    scope = [
        x
        for x in graph.reqs.values()
        if x.id != rid
        and graph.eligible(x.id)
        and x.classification == "Confirmed"
        and (
            x.id in adjacent
            or x.category in {"deliverable", "exclusion", "constraint", "deadline"}
        )
    ]
    return {
        "project": graph.state.project.title,
        "decision": r.claim,
        "category": r.category,
        "status": r.classification,
        "wording": [e.quote for e in r.evidence],
        "confirmed": [(x.category, x.claim) for x in scope],
    }


def relevant_context(graph, rid, option):
    context = interpretation_context(graph, rid)
    if not context:
        return None
    # Background activities help generation but do not all invalidate a choice.
    adjacent = {edge.source for edge in graph.parents[rid]} | {
        edge.target for edge in graph.edges[rid]
    }
    terms = set(
        re.findall(
            r"[a-z]{4,}",
            (
                context["decision"]
                + " "
                + option.label
                + " "
                + option.impact
                + " "
                + " ".join(option.details.dependencies)
            ).lower(),
        )
    )
    terms -= {
        "with",
        "will",
        "from",
        "that",
        "this",
        "client",
        "customers",
        "should",
        "have",
        "need",
    }
    context["confirmed"] = [
        (x.category, x.claim)
        for x in graph.reqs.values()
        if x.id != rid
        and x.classification == "Confirmed"
        and graph.eligible(x.id)
        and (
            x.id in adjacent
            or x.category in {"constraint", "exclusion"}
            or terms.intersection(re.findall(r"[a-z]{4,}", x.claim.lower()))
        )
    ]
    return context


def outdated_options(graph):
    contexts = {}
    stale = set()
    for option in graph.options.values():
        if not option.details or option.lifecycle == "Active":
            continue
        rid = graph.groups[option.group_id].requirement_id
        version = option.details.source_version
        if version not in contexts:
            contexts[version] = Graph(
                graph.state.model_copy(
                    update={
                        "revisions": graph.state.revisions[:version],
                        "version": version,
                    }
                )
            )
        if relevant_context(graph, rid, option) != relevant_context(
            contexts[version], rid, option
        ):
            stale.add(option.id)
    # A comparison is one generated batch. Refresh its siblings together.
    groups = {graph.options[key].group_id for key in stale}
    return {
        a.id
        for a in graph.options.values()
        if a.group_id in groups and a.lifecycle != "Active"
    }


def workspace(state: ProjectState, order: tuple[str, ...] = ()) -> Workspace:
    graph = Graph(state)
    questions, decisions = rank(graph)
    index = {q.id: q for q in questions}
    if len(order) != len(set(order)) or not set(order) <= index.keys():
        raise ValueError("Unknown or duplicate question")
    questions = tuple(index[i] for i in order) + tuple(
        q for q in questions if q.id not in order
    )
    message = "\n".join(f"{i}. {q.text}" for i, q in enumerate(questions[:3], 1))
    if message:
        message = "Could you clarify the following?\n" + message
    root = state.project.id
    children = defaultdict(list)
    nodes = {}

    def add(
        identity,
        parent,
        kind,
        label,
        available=True,
        option=None,
        requirement=None,
        expansion="Leaf",
    ):
        if parent is not None:
            children[parent].append(identity)
        nodes[identity] = {
            "id": identity,
            "parent_id": parent,
            "kind": kind,
            "label": label,
            "option": option,
            "requirement": requirement,
            "available": available,
            "expansion": expansion,
        }

    add(root, None, "Project", state.project.title)
    # Explicit visual parent wins. A unique conditional member can hang from
    # its option. Shared members have one visual home and multiple links.
    parents = {}
    for r in graph.reqs.values():
        options = [a.id for group in graph.members[r.id].values() for a in group]
        parents[r.id] = r.parent_id or (options[0] if len(options) == 1 else None)
    categories = defaultdict(list)
    for r in graph.reqs.values():
        if not parents[r.id]:
            categories[area(r)].append(r.id)
    buckets = {}
    for category, ids in categories.items():
        if category and len(ids) > 1 and len(categories) > 1:
            identity = "category:" + category
            while (
                identity in graph.reqs or identity in graph.options or identity in nodes
            ):
                identity += "_"
            buckets[category] = identity
            add(identity, root, "Category", category)
    grouped = {g.requirement_id for g in graph.groups.values()}
    explored = {graph.groups[a.group_id].requirement_id for a in graph.options.values()}
    # Keep the decision label on the parent and the chosen wording on its leaf.
    names = {}
    for prior, revision in zip(state.revisions, state.revisions[1:], strict=False):
        if not revision.reply_id or prior.reply_id == revision.reply_id:
            continue
        for line in revision.redlines:
            if line.kind == "Selection":
                previous = next(
                    (
                        item
                        for item in prior.snapshot.requirements
                        if item.id == line.target
                    ),
                    None,
                )
                if previous and previous.classification != "Confirmed":
                    names[line.target] = display_label(previous)
    selected = {
        graph.groups[a.group_id].requirement_id
        for a in graph.options.values()
        if a.lifecycle == "Active"
    }
    for r in graph.reqs.values():
        expansion = (
            "Expanded"
            if r.id in explored
            else "Unexpanded"
            if r.id in grouped
            else "Leaf"
        )
        add(
            r.id,
            parents[r.id] or buckets.get(area(r), root),
            "Requirement",
            names.get(r.id, display_label(r)) if r.id in selected else display_label(r),
            graph.eligible(r.id),
            requirement=r,
            expansion=expansion,
        )
    stale = outdated_options(graph)
    for a in graph.options.values():
        owner = graph.groups[a.group_id].requirement_id
        add(
            a.id,
            owner,
            "Alternative",
            a.label,
            graph.eligible(owner) and a.lifecycle != "Inactive",
            option=a,
            expansion="Expanded" if a.expanded or a.member_ids else "Unexpanded",
        )
        nodes[a.id]["outdated"] = a.id in stale
    for identity, data in nodes.items():
        if children[identity] and data["expansion"] == "Leaf":
            data["expansion"] = "Expanded"
    confirmed = [
        r
        for r in graph.reqs.values()
        if r.classification == "Confirmed" and graph.eligible(r.id)
    ]
    return Workspace(
        project=state.project,
        version=state.version,
        root_id=root,
        nodes=tuple(
            TreeNode(**data, child_ids=tuple(children[i])) for i, data in nodes.items()
        ),
        groups=graph.snap.groups,
        links=tuple(e for edges in graph.edges.values() for e in edges),
        open_decisions=len(decisions),
        decisions=decisions,
        next_question=questions[0] if questions else None,
        questions=questions,
        message=message,
        deliverables=tuple(r for r in confirmed if r.category == "deliverable"),
        exclusions=tuple(r for r in confirmed if r.category == "exclusion"),
        partial=graph.partial,
    )


def ripple(state: ProjectState, changed_id: str) -> Ripple:
    """Potential change. Question differences simulate withdrawal only, without writing."""
    graph = Graph(state)
    if changed_id not in graph.reqs:
        raise ValueError("Unknown requirement")
    distances, via = graph.paths(changed_id)
    certain = {changed_id}
    queue = deque([changed_id])
    while queue:
        for edge in graph.edges[queue.popleft()]:
            if edge.relation == "Prerequisite" and edge.target not in certain:
                certain.add(edge.target)
                queue.append(edge.target)
    effects = [
        Effect(
            id=i,
            distance=d,
            certainty="Dependency" if i in certain else "Possible",
            via=tuple(via[i]),
        )
        for i, d in distances.items()
    ]
    affected = set(distances) | {changed_id}
    before, _ = rank(graph)
    after, _ = rank(graph, changed_id)
    retained = {key(q.text) for q in after}
    return Ripple(
        changed_id=changed_id,
        direct=tuple(e for e in effects if e.distance == 1),
        indirect=tuple(e for e in effects if e.distance > 1),
        unaffected=tuple(i for i in graph.reqs if i not in affected),
        reconsider=tuple(i for i in distances if graph.reqs[i].lifecycle != "Inactive"),
        irrelevant_questions=tuple(q.id for q in before if key(q.text) not in retained),
        reconsider_options=tuple(
            a.id
            for a in graph.options.values()
            if a.lifecycle == "Inactive"
            and (
                graph.groups[a.group_id].requirement_id in affected
                or affected.intersection(a.member_ids)
            )
        ),
    )
