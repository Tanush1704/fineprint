"""Build explicit synthetic renderer fixtures, never a fallback for analysis."""

import json
from pathlib import Path

from app.domain import (
    Alternative,
    DecisionGroup,
    Dependency,
    Evidence,
    Project,
    ProjectState,
    Question,
    Requirement,
    Revision,
    RevisionEvent,
    Snapshot,
    SourceMessage,
)
from app.scope import workspace

DEST = Path(__file__).resolve().parents[1] / "frontend/public"


def synthetic(crowded=False):
    title = "Field Guide" if crowded else "Willow Bakery"
    rows = []

    def add(
        identity, label, phrase="", parent=None, kind="feature", status="Confirmed"
    ):
        rows.append((identity, label, phrase, parent, kind, status))

    if crowded:
        sections = {
            "Editorial": [
                "Style guide",
                "Index",
                "Fact checking",
                "Photo credits",
                "Foreword",
            ],
            "Illustration": ["Wildflowers", "Pollinators", "Trees", "Ferns", "Grasses"],
            "Print": ["Paper stock", "Proofs", "Binding", "Cover finish", "Print run"],
            "Digital": ["ePub", "Search", "Bookmarks", "Alt text", "Reader notes"],
            "Distribution": [
                "Bookshops",
                "Libraries",
                "Schools",
                "Mail orders",
                "Markets",
            ],
            "Research": [
                "Field visits",
                "Interviews",
                "Citations",
                "Peer review",
                "Taxonomy",
            ],
        }
        for i, (section, names) in enumerate(sections.items()):
            add(str(i), section, section, kind="deliverable")
            for j, name in enumerate(names):
                pending = (i + j) % 4 == 0
                add(
                    f"{i}-{j}",
                    name,
                    ("Possibly " if pending else "") + name,
                    str(i),
                    status="Unclear" if pending else "Confirmed",
                )
        text = "Prepare a field guide with these workstreams. " + "".join(
            section
            + " — "
            + ", ".join(
                ("Possibly " if (i + j) % 4 == 0 else "") + n
                for j, n in enumerate(names)
            )
            + ". "
            for i, (section, names) in enumerate(sections.items())
        )
    else:
        text = "We’d like a new website for Willow Bakery with a product catalogue and online ordering. Include a cart and checkout. Use a simple design. We’ll supply the photos. We may need a copywriter. Launch on 5 May. Launch on 12 May."
        add("orders", "Online ordering", "online ordering", kind="feature")
        add("checkout", "Cart & checkout", "cart and checkout", "orders")
        add("payment", "Payment method", parent="checkout", status="Missing")
        add("receipt", "Order confirmation", parent="checkout", status="Missing")
        add(
            "content",
            "Content",
            "We may need a copywriter",
            "",
            kind="responsibility",
            status="Unclear",
        )
        add(
            "photo",
            "Product photos",
            "We’ll supply the photos",
            "content",
            "responsibility",
        )
        add("catalogue", "Catalogue", "product catalogue", kind="deliverable")
        add(
            "design",
            "Design direction",
            "simple design",
            kind="design",
            status="Unclear",
        )
        add(
            "date",
            "Launch date",
            ("Launch on 5 May.", "Launch on 12 May."),
            kind="deadline",
            status="Conflict",
        )
    source = SourceMessage(id="request", origin="Client", text=text)
    reqs = []
    for identity, label, phrase, parent, kind, status in rows:
        quotes = phrase if isinstance(phrase, tuple) else [phrase] if phrase else []
        refs = [
            Evidence(
                source_id=source.id,
                start=text.index(q),
                end=text.index(q) + len(q),
                quote=q,
            )
            for q in quotes
        ]
        reqs.append(
            Requirement(
                id=identity,
                claim=label,
                parent_id=parent or None,
                origin="Client",
                category=kind,
                classification=status,
                review="Approved" if status == "Confirmed" else "Pending",
                lifecycle="Active",
                evidence=refs,
            )
        )
    groups = []
    options = []
    questions = []
    deps = []
    if not crowded:
        groups.append(
            DecisionGroup(id="route", requirement_id="orders", mode="Exclusive")
        )
        for name in ("WhatsApp ordering", "Enquiry form"):
            options.append(
                Alternative(
                    id=name,
                    label=name,
                    impact="Outside the chosen ordering flow.",
                    origin="AI",
                    lifecycle="Inactive",
                    group_id="route",
                    member_ids=[],
                )
            )
        groups.append(
            DecisionGroup(id="visual", requirement_id="design", mode="Compatible")
        )
        options.append(
            Alternative(
                id="visual-option",
                label="Custom lettering",
                impact="Would require lettering artwork.",
                origin="AI",
                lifecycle="Proposed",
                group_id="visual",
                member_ids=[],
            )
        )
        for identity, question in [
            ("payment", "Which payment methods should customers be able to use?"),
            ("receipt", "How should customers receive their order confirmation?"),
            ("content", "Who will write the website copy?"),
        ]:
            groups.append(
                DecisionGroup(
                    id="g-" + identity, requirement_id=identity, mode="Compatible"
                )
            )
            questions.append(
                Question(
                    id="q-" + identity,
                    version=1,
                    text=question,
                    group_id="g-" + identity,
                )
            )
        deps = [
            Dependency(prerequisite_id=a, requirement_id=b)
            for a, b in [
                ("orders", "checkout"),
                ("checkout", "payment"),
                ("checkout", "receipt"),
                ("catalogue", "orders"),
            ]
        ]
    snapshot = Snapshot(
        sources=[source],
        requirements=reqs,
        groups=groups,
        alternatives=options,
        questions=questions,
        dependencies=deps,
        changes=[],
    )
    event = RevisionEvent(
        id="initial",
        base_version=0,
        kind="Add",
        affected_ids=[source.id],
        reason="Synthetic renderer demonstration.",
        change_id=None,
    )
    state = ProjectState(
        schema_version="1",
        version=1,
        project=Project(id="project", title=title),
        revisions=[Revision(version=1, snapshot=snapshot, event=event)],
    )
    return {
        "state": state.model_dump(mode="json"),
        "workspace": workspace(state).model_dump(mode="json"),
    }


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True)
    for name in ("mixed", "crowded"):
        (DEST / f"synthetic-{name}.json").write_text(
            json.dumps(synthetic(name == "crowded"), ensure_ascii=False) + "\n"
        )
