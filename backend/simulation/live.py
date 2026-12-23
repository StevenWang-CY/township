"""A conversation while it is going on: what the stage knows about it, turn by turn."""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from backend.community.typeset import typeset
from backend.core.scenario import RoundSpec
from backend.core.types import AgentState

from .encounters import Encounter
from .exchange import Exchange, Turn
from .influence import Readout
from .words import Talking


def clip_text(text: str, limit: int) -> str:
    """Truncate for display events at a word boundary with an ellipsis."""
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    space = cut.rfind(" ")
    if space > limit // 2:
        cut = cut[:space]
    return cut.rstrip(" ,;:") + "…"


@dataclass
class Live:
    meeting: Encounter
    exchange: Exchange
    id: str
    talking: Talking
    town: str
    round: int
    spec: RoundSpec | None
    # Where everyone stood as it began.
    stances: dict[str, str]
    before: dict[str, Readout]
    #: The engine's own words for each turn (None for a gesture), found before
    #: anyone speaks. A model may put any of them its own way.
    script: list[str | None] = field(default_factory=list)
    #: What was said, turn by turn ("" for a turn that was only a gesture).
    spoken: list[tuple[Turn, str]] = field(default_factory=list)
    #: listener -> argument -> how far it pushed them.
    pushes: dict[str, dict[str, float]] = field(default_factory=dict)
    #: What a model said somebody took away, when one spoke for them.
    takeaways: dict[str, str] = field(default_factory=dict)
    sentiments: dict[str, str] = field(default_factory=dict)

    @property
    def people(self) -> list[AgentState]:
        return self.meeting.members

    @property
    def ref(self) -> str:
        return f"conv:{self.id}"

    @property
    def roles(self) -> dict[str, str]:
        parts = ("initiator", "respondent")
        return {
            p.agent_id: parts[n] if n < len(parts) else "listener"
            for n, p in enumerate(self.people)
        }

    @property
    def topic(self) -> str:
        if self.exchange.matter:
            return typeset(self.exchange.matter.short)
        return "Making up" if self.meeting.kind == "repair" else "This and that"

    def rng(self, purpose: str) -> random.Random:
        return random.Random(f"{self.id}|{purpose}")
