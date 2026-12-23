"""
A resident as the run has made them: what they think and why, whom they have
talked with, what they still owe somebody. All of it is saved in a checkpoint,
so everything added since the first ones has a default.
"""

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field

from .persona import AgentDefinition


class CivicAgentState(StrEnum):
    IDLE = "idle"
    OBSERVING = "observing"
    DISCUSSING = "discussing"
    REFLECTING = "reflecting"
    DECIDED = "decided"
    ERROR = "error"


class Opinion(BaseModel):
    # `candidate` is the wire-stable field name for "current stance" — its
    # value is one of the active scenario's stance ids (options + undecided).
    # A model may only name one it was offered (Context.take_down).
    candidate: str
    confidence: int = Field(ge=0, le=100)
    reasoning: str
    top_issues: list[str]
    dealbreaker: str | None = None
    round_number: int


# Legacy internal conversation record (used by AgentState memory storage).
# Kept under a distinct name so the wire-level `Conversation` model can match
# the frontend exactly without breaking persisted state.
class ConversationRecord(BaseModel):
    agents: list[str]
    location: str
    topic: str
    dialogue: str
    key_takeaways: dict[str, str]
    round_number: int
    # ── Model II additions (optional for persisted states) ──
    id: str | None = None
    # agent id → stance held when they spoke
    partner_stances: dict[str, str] = Field(default_factory=dict)
    # agent id → sentiment of their lines
    sentiments: dict[str, str] = Field(default_factory=dict)
    # ── the shape of the talk (optional for persisted states) ──
    roles: dict[str, str] = Field(default_factory=dict)
    kind: str = "talk"
    why: str = ""
    town: str = ""
    # the argument it turned on, and its issue
    matter: str | None = None
    issue: str | None = None
    # [{by, to, move, argument}] in order, one per line of ``dialogue`` (a line
    # is blank after the name when the turn was only a gesture)
    turns: list[dict] = Field(default_factory=list)
    # agent id → moved | firmed | softened | held | same
    outcomes: dict[str, str] = Field(default_factory=dict)
    # where each of them stood before it began
    stops: dict[str, str] = Field(default_factory=dict)


class LedgerEntry(BaseModel):
    """One recorded push on a resident's beliefs (the source of every cause)."""

    round: int
    kind: Literal["seed", "conversation", "news", "gossip", "god_view", "event", "reflection"]
    # "conv:<id>" | "news:<id>" | "gossip:<id>" | "persona:<concern>" | "god:<id>"
    ref: str
    agent_id: str | None = None  # the other party, when there is one
    option: str
    delta: float
    note: str = ""
    # The argument that did it, and how it reached them:
    # told | overheard | answered | no_answer
    argument_id: str | None = None
    how: str | None = None


class HeldArgument(BaseModel):
    """How firmly a resident holds one argument (0..1), and how far it has been
    answered for them (0..1)."""

    strength: float = 0.0
    answered: float = 0.0
    # Theirs before anyone said it to them: it does not fade.
    own: bool = False
    # Who first made it to them, and when they last heard it.
    from_id: str | None = None
    last_round: int = 0
    times: int = 0


class Contact(BaseModel):
    """What there is between a resident and someone they have talked with."""

    last_round: int
    times: int = 1
    # Where the other one stood when they last spoke.
    stance: str = ""
    # The issues of their last few talks, and the arguments already used on them.
    issues: list[str] = Field(default_factory=list)
    told: list[str] = Field(default_factory=list)
    # A quarrel leaves some; it eases by the beat, or all at once when they make up.
    strain: float = 0.0


class Thread(BaseModel):
    """Unfinished business: a question left open, an errand, a quarrel."""

    id: str
    kind: Literal["unanswered", "errand", "quarrel"]
    owner: str
    other: str
    argument_id: str | None = None
    text: str = ""
    issue: str | None = None
    opened_round: int
    due_round: int
    # The conversation (or goal) it comes from.
    ref: str = ""
    # unanswered: open → answered → returned | settled; or lapsed, or came_round
    # errand: open → done | missed. quarrel: open → repaired | drifted
    status: str = "open"
    helper_id: str | None = None
    reply_id: str | None = None


class Beliefs(BaseModel):
    """The influence model's per-resident state (see simulation/influence.py)."""

    # option id → utility (higher = preferred); the read-out stance is the argmax
    utilities: dict[str, float] = Field(default_factory=dict)
    # issue id → normalised weight
    weights: dict[str, float] = Field(default_factory=dict)
    # persuadability, party_loyalty, media_diet
    traits: dict[str, float] = Field(default_factory=dict)
    ledger: list[LedgerEntry] = Field(default_factory=list)
    # count of distinct pushes since the seed (feeds confidence)
    evidence: int = 0
    # the round of the resident's last opinion read-out
    last_reflection_round: int = 0
    # ── long-run dynamics ──
    # the persona's own utilities; pushes decay back toward them beat by beat
    anchor: dict[str, float] = Field(default_factory=dict)
    # consecutive read-outs with the same favourite (firms confidence)
    streak: int = 0
    last_top: str | None = None
    # the option ahead at the last read-out, whether or not they had decided,
    # and whether they were then holding on to a choice by less than it takes
    leaning: str | None = None
    wavering: bool = False
    # option id → the people and headlines that have argued for it
    sources: dict[str, list[str]] = Field(default_factory=dict)
    # Whose beliefs these are: settles a dead heat without looking at labels.
    salt: str = ""


class MemoryRecord(BaseModel):
    """Typed memory with the refs the resident may cite when they change their mind."""

    kind: Literal[
        "seed", "conversation", "news", "gossip", "reflection", "ballot", "god_view", "event"
    ]
    round: int
    text: str
    refs: list[str] = Field(default_factory=list)
    salience: float = 0.5


class Ballot(BaseModel):
    option: str | None  # None = abstained
    confidence: int = Field(ge=0, le=100)
    reason: str = ""
    round: int
    # held | stuck | leaning | party | first_instinct | blank | stayed_home
    how: str = ""


class AgentState(BaseModel):
    agent_id: str  # slug from filename
    definition: AgentDefinition
    current_location: str
    memories: list[str] = Field(default_factory=list)
    opinions: list[Opinion] = Field(default_factory=list)
    conversations: list[ConversationRecord] = Field(default_factory=list)
    state: CivicAgentState = CivicAgentState.IDLE
    # ── Model II (all optional so persisted states before it still load) ──
    beliefs: Beliefs | None = None
    memory_records: list[MemoryRecord] = Field(default_factory=list)
    ballot: Ballot | None = None
    # For a resident who cannot vote: what they would have chosen (None = could
    # not say). Set on the day of the vote, never counted.
    would_have_chosen: str | None = None
    # The town the resident is in right now (commuting, events); None = home.
    current_town: str | None = None
    # Heard in another town and not yet retold at home: (argument id, ref)
    pending_topics: list[list[str]] = Field(default_factory=list)
    # Relationships that grew during the run: agent id → trust 0..1
    relationships_dyn: dict[str, float] = Field(default_factory=dict)
    # ── Social state (optional so checkpoints before it still load) ──
    arguments: dict[str, HeldArgument] = Field(default_factory=dict)
    contacts: dict[str, Contact] = Field(default_factory=dict)
    threads: list[Thread] = Field(default_factory=list)

    @property
    def current_opinion(self) -> Opinion | None:
        return self.opinions[-1] if self.opinions else None

    def remember(
        self,
        kind: str,
        round_num: int,
        text: str,
        refs: list[str] | None = None,
        salience: float = 0.5,
    ) -> None:
        """Record a memory both as the legacy string and as a typed record."""
        self.memories.append(text)
        self.memory_records.append(
            MemoryRecord(
                kind=kind,  # type: ignore[arg-type]
                round=round_num,
                text=text,
                refs=list(refs or []),
                salience=salience,
            )
        )

    def get_recent_memories(self, n: int = 10) -> list[str]:
        return self.memories[-n:]
