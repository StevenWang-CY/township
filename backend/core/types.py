"""
What goes out: the typed event stream every client and every recording is made
of, and the summaries at the end of a run. ``frontend/src/types/messages.ts``
mirrors it, and ``tests/test_wire_contract.py`` holds the two together.

Personas live in ``persona.py`` and a resident's state in ``state.py``; both
are importable from here.
"""

from typing import Any, Literal

from pydantic import BaseModel, Field

from .persona import VOICE_MOMENTS, AgentDefinition, ErrandLine, PersonaLines
from .state import (
    AgentState,
    Ballot,
    Beliefs,
    CivicAgentState,
    Contact,
    ConversationRecord,
    HeldArgument,
    LedgerEntry,
    MemoryRecord,
    Opinion,
    Thread,
)

__all__ = [
    "VOICE_MOMENTS",
    "AgentDefinition",
    "AgentState",
    "Ballot",
    "Beliefs",
    "CivicAgentState",
    "Contact",
    "ConversationRecord",
    "ErrandLine",
    "HeldArgument",
    "LedgerEntry",
    "MemoryRecord",
    "Opinion",
    "PersonaLines",
    "Thread",
]


class TalkReason(BaseModel):
    """Why these people are talking, for a caption: "Nell owed Marcus an answer." """

    # place | tie | curious | visit | errand | answer | help | repair
    kind: str
    text: str = ""


class TalkMatter(BaseModel):
    """What a conversation turned on: one argument, and the issue it belongs to."""

    issue: str
    issue_label: str = ""
    # What the talk is called on the page: a few words, 32 characters at most.
    label: str
    argument_id: str


class Conversation(BaseModel):
    """
    Wire-level conversation payload (matches the frontend Conversation interface
    exactly — see frontend/src/types/messages.ts).
    """

    id: str
    participants: list[str]  # agent ids, whoever opened first, then whoever answered
    participant_names: list[str]
    town: str
    location: str
    topic: str
    summary: str = ""
    round: int
    timestamp: str  # in the town's own time; "" when the plan has no calendar
    # ── additive (recordings before them omit these) ──
    roles: dict[str, Literal["initiator", "respondent", "listener"]] = Field(default_factory=dict)
    # talk | homework (asking a friend for an answer) | return (bringing one back) | repair
    kind: str | None = None
    why: TalkReason | None = None
    matter: TalkMatter | None = None
    # The unfinished business this talk picks up.
    thread_id: str | None = None


class NewsReaction(BaseModel):
    # Optional extensions so the wire payload can carry agent_id / town / headline
    # exactly as the frontend NewsReaction expects (frontend/src/types/messages.ts).
    agent_id: str | None = None
    agent_name: str
    town: str | None = None
    headline: str | None = None
    # Kept for backwards-compat with older callers that set `event` instead of
    # `headline`. The wire DTO prefers `headline`.
    event: str | None = None
    emotional_response: Literal["angry", "hopeful", "anxious", "indifferent", "confused"]
    impact_on_vote: Literal["strengthens_current", "weakens_current", "changes_mind", "no_effect"]
    reasoning: str


# ─── Simulation events (discriminated union, past-tense to match frontend) ───


class RoundStartedEvent(BaseModel):
    type: Literal["round_started"] = "round_started"
    round: int
    town: str | None = None
    total_rounds: int
    # ── Campaign calendar (additive; the quick plan leaves these None) ──
    day: int | None = None
    date: str | None = None
    weekday: str | None = None
    beat: str | None = None
    label: str | None = None
    preset: str | None = None


class RoundEndedEvent(BaseModel):
    type: Literal["round_ended"] = "round_ended"
    round: int
    town: str | None = None
    # Wire-format TownSummary dicts (see backend/core/wire.py::town_summary_to_wire)
    summary: list[dict] = Field(default_factory=list)
    # Residents who cast their ballot in this round's ``decide`` phase. Additive:
    # the frontend also derives decisions from the final summary, so recordings
    # made before this field existed still replay the election.
    decided_agent_ids: list[str] = Field(default_factory=list)
    # Additive: residents who cannot vote, and what they would have chosen
    # (None = could not say). Never part of any count.
    would_have_chosen: dict[str, str | None] = Field(default_factory=dict)


class AgentMovedEvent(BaseModel):
    type: Literal["agent_moved"] = "agent_moved"
    agent_id: str
    agent_name: str
    # The town the move happens in — a commuter's host town for the beat.
    town: str
    # Additive (Community II): where the resident lives; None means `town`.
    home_town: str | None = None
    from_location: str | None = None
    to_location: str
    # Coordinates (used by the Phaser scene when available)
    x: float | None = None
    y: float | None = None

    # Backwards-compatible alias getters
    @property
    def location(self) -> str:
        return self.to_location


class ConversationStartedEvent(BaseModel):
    type: Literal["conversation_started"] = "conversation_started"
    conversation: Conversation


class TalkOutcome(BaseModel):
    """What one conversation did to one person in it."""

    agent_id: str
    # moved | firmed | softened | held (heard the other side and stayed) | same
    outcome: str
    # The argument that did most of it, when one did.
    argument_id: str | None = None


class ThreadRef(BaseModel):
    """Unfinished business as the wire names it."""

    id: str
    kind: str
    status: str
    owner: str
    other: str


class ConversationEndedEvent(BaseModel):
    type: Literal["conversation_ended"] = "conversation_ended"
    conversation_id: str
    summary: str = ""
    # Additive: what each participant took away, by resident id.
    takeaways: dict[str, str] = Field(default_factory=dict)
    # Additive: where it took place, so a viewer of one town can ignore the rest.
    town: str | None = None
    outcomes: list[TalkOutcome] = Field(default_factory=list)
    # The unfinished business this talk opened or closed.
    thread: ThreadRef | None = None


class AgentSpeechEvent(BaseModel):
    type: Literal["agent_speech"] = "agent_speech"
    agent_id: str
    agent_name: str
    town: str
    text: str
    location: str = ""
    sentiment: Literal["positive", "negative", "neutral"] = "neutral"
    gesture: str | None = None  # nod | shake_head | shrug | laugh | point | none
    # Additive: the conversation this line belongs to (None for a remark).
    conversation_id: str | None = None
    # Additive: whom it is said to, its place in the talk (0-based), what it
    # does (raise, counter, hold, ...) and the argument it carries.
    to: str | None = None
    turn: int | None = None
    move: str | None = None
    argument_id: str | None = None


class InfluenceRef(BaseModel):
    """One cited cause of an opinion change (validated against the ledger)."""

    kind: Literal["conversation", "news", "gossip", "persona", "seed", "god_view", "event"]
    ref: str  # "conv:<id>" | "news:<id>" | "gossip:<id>" | "persona:<concern>" | "god:<id>"
    agent_id: str | None = None
    direction: Literal["toward", "away"] = "toward"
    weight: float = Field(default=0.5, ge=0.0, le=1.0)
    note: str = Field(default="", max_length=160)
    # Additive: the argument behind it, and how it reached them:
    # told | overheard | answered | no_answer
    argument_id: str | None = None
    how: str | None = None


class HeldAgainst(BaseModel):
    """The strongest thing said against a view that someone kept anyway."""

    agent_id: str | None = None
    argument_id: str | None = None
    note: str = Field(default="", max_length=160)


class OpinionTrigger(BaseModel):
    """What prompted the read-out that changed (or restated) the opinion."""

    kind: Literal["seed", "conversation", "news", "reflection", "decision", "god_view", "gossip"]
    conversation_id: str | None = None
    partner_ids: list[str] = Field(default_factory=list)
    news_id: str | None = None
    headline: str | None = None


class OpinionChangedEvent(BaseModel):
    type: Literal["opinion_changed"] = "opinion_changed"
    agent_id: str
    agent_name: str
    town: str
    old_opinion: Opinion | None = None
    new_opinion: Opinion
    # ── Causal fields (additive; recordings before them omit these) ──
    round: int | None = None
    trigger: OpinionTrigger | None = None
    influences: list[InfluenceRef] = Field(default_factory=list)
    reason: str | None = Field(default=None, max_length=200)
    delta_confidence: int | None = None
    # Additive: set when they heard the other side and stayed.
    held_against: HeldAgainst | None = None


class BallotCastEvent(BaseModel):
    """A resident's ballot on decision day (option None = abstained)."""

    type: Literal["ballot_cast"] = "ballot_cast"
    agent_id: str
    agent_name: str
    town: str
    option: str | None
    confidence: int = Field(ge=0, le=100)
    reason: str = ""
    round: int


class NewsInjectedEvent(BaseModel):
    type: Literal["news_injected"] = "news_injected"
    headline: str
    description: str
    round: int = 0
    # ── additive: the scenario's news id and the towns it reached (empty = all) ──
    news_id: str | None = None
    towns: list[str] = Field(default_factory=list)


class ElectionResultEvent(BaseModel):
    """The tally published on the results beat (per town, then the district)."""

    type: Literal["election_result"] = "election_result"
    town: str | None = None  # None = the district roll-up
    per_town: dict[str, dict] = Field(default_factory=dict)
    district: dict | None = None
    round: int = 0
    day: int | None = None
    date: str | None = None


class NewsReactionEvent(BaseModel):
    type: Literal["news_reaction"] = "news_reaction"
    reaction: NewsReaction


class CrossTownGossipEvent(BaseModel):
    type: Literal["cross_town_gossip"] = "cross_town_gossip"
    from_town: str
    to_town: str
    from_agent: str
    to_agent: str
    message: str


class GodViewInjectionEvent(BaseModel):
    type: Literal["god_view_injection"] = "god_view_injection"
    variable: str
    description: str


class GodsViewResultEvent(BaseModel):
    type: Literal["gods_view_result"] = "gods_view_result"
    prompt: str
    # Wire-format reaction dicts (see backend/core/wire.py::news_reaction_to_wire).
    # We intentionally keep this loose — the route serializes Pydantic models
    # into the exact frontend `NewsReaction` shape before publishing.
    reactions: list[dict] = Field(default_factory=list)


class SimulationStartedEvent(BaseModel):
    type: Literal["simulation_started"] = "simulation_started"
    agents: list[dict] = Field(default_factory=list)
    towns: list[str] = Field(default_factory=list)
    # ── Campaign calendar (additive) ──
    preset: str | None = None
    # [{round, phases, clock, day, date, beat, label}] — the run's own plan
    plan: list[dict] = Field(default_factory=list)
    # Which run this is. A resumed run keeps its id, so a page that watched the
    # first half knows it for the same one.
    run_id: str | None = None
    resumed_from_day: int | None = None


class SimulationEndedEvent(BaseModel):
    type: Literal["simulation_ended"] = "simulation_ended"
    # Wire-format DistrictSummary dict (see backend/core/wire.py::district_summary_to_wire)
    summary: dict = Field(default_factory=dict)


# ── New ambient / atmospheric events (§3.2, §5.2, §7) ──


class WorldClockTickEvent(BaseModel):
    type: Literal["world_clock_tick"] = "world_clock_tick"
    hour: int
    minute: int
    town: str | None = None
    day: int | None = None
    date: str | None = None


class WeatherChangedEvent(BaseModel):
    type: Literal["weather_changed"] = "weather_changed"
    weather: Literal["clear", "cloudy", "rain", "snow", "fog"]
    town: str | None = None


class RelationshipUpdateEvent(BaseModel):
    """Deprecated legacy wire shape; private relationship state is HTTP-only."""

    type: Literal["relationship_update"] = "relationship_update"
    agent_id: str
    player_id: str
    trust: int
    delta: int
    classification: str


# Browser-private state must never enter the shared EventBus, persisted run
# artifacts, exports, or replay stream. Keep the legacy model deserializable so
# old caches remain readable, but centralize the deny-list used at every egress.
PRIVATE_EVENT_TYPES = frozenset({"relationship_update"})


def is_private_event(event: Any) -> bool:
    event_type = event.get("type") if isinstance(event, dict) else getattr(event, "type", None)
    return event_type in PRIVATE_EVENT_TYPES


SimulationEvent = (
    RoundStartedEvent
    | RoundEndedEvent
    | AgentMovedEvent
    | ConversationStartedEvent
    | ConversationEndedEvent
    | AgentSpeechEvent
    | OpinionChangedEvent
    | BallotCastEvent
    | ElectionResultEvent
    | NewsInjectedEvent
    | NewsReactionEvent
    | CrossTownGossipEvent
    | GodViewInjectionEvent
    | GodsViewResultEvent
    | SimulationStartedEvent
    | SimulationEndedEvent
    | WorldClockTickEvent
    | WeatherChangedEvent
    | RelationshipUpdateEvent
)


class TownSummary(BaseModel):
    town: str
    opinion_distribution: dict[str, int]  # candidate -> count
    top_issues: list[dict] = Field(default_factory=list)  # [{"issue": str, "importance": float}]
    agent_summaries: list[dict]  # per-agent summary cards
    total_conversations: int
    rounds_completed: int
    failed_agents: int = 0  # agents whose LLM calls errored out
    # ── Model II (additive) ──
    # {"mode": "ballots"|"straw_poll", "tally": {...}, "winner": id|None, "margin": int,
    #  "margin_pct": float, "turnout": float, "undecided": int, "abstained": int, "eligible": int}
    election: dict | None = None
    # "Carlos & Tom at Bodega Row (r2): rent" — the conversations that moved people most
    notable_conversations: list[str] = Field(default_factory=list)
    # issues most residents rank at the top
    consensus_points: list[str] = Field(default_factory=list)
    # stance counts per tier ("voice" / "neighbor") — voices stay separable
    by_tier: dict[str, dict[str, int]] = Field(default_factory=dict)


class DistrictSummary(BaseModel):
    by_town: dict[str, TownSummary]
    consensus_zones: list[str]  # Issues where 70%+ agents agree
    fault_lines: list[str]  # Highest inter-town disagreement
    prediction: dict[str, float]  # candidate -> percentage
    total_agents: int
    total_conversations: int
    total_cost: float
    failed_agents: int = 0  # sum of failed agents across all towns
    # ── Model II (additive) ──
    # {"mode", "per_town": {town: TownSummary.election}, "district": {...},
    #  "swing_residents": [{agent_id, name, town, from, to, round, trigger}]}
    election: dict | None = None
    # top gossip topics that crossed town lines
    cross_town_themes: list[str] = Field(default_factory=list)
