"""Version 1 only. Future versions need explicit migration before admission."""

from typing import Literal

from pydantic import Field

from .analysis import Strict
from .domain import ProjectState
from .scope import workspace


class Preferences(Strict):
    width: float = Field(ge=23, le=49)
    panel: bool
    full: bool
    evidence: bool
    review: bool
    alternatives: bool
    branches: list[str]
    fold: list[str] | None
    selected: str | None
    reply: str = Field(max_length=4000)
    activeQuestion: str | None = Field(
        default=None, max_length=512, exclude_if=lambda v: v is None
    )
    questionVersion: int = Field(ge=0)


class Backup(Strict):
    format: Literal["fineprint-project"]
    version: Literal[1]
    demo: bool
    state: ProjectState
    preferences: Preferences


def project_view(raw):
    data = Backup.model_validate_json(raw)
    state = data.state
    if (
        len(state.project.title) > 80
        or data.preferences.questionVersion > state.version
    ):
        raise ValueError("Invalid project metadata")
    view = workspace(state)
    if len({n.id for n in view.nodes}) != len(view.nodes):
        raise ValueError("Duplicate project node")
    return {"backup": data, "workspace": view}
