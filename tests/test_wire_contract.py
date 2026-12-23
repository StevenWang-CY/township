"""
Cross-side WebSocket event contract test.

Reconciles the backend Pydantic event `type` literals against the frontend
TypeScript discriminated union (messages.ts) and the useWebSocket reducer.
This is the single guard that would catch the original §0.1 past-tense drift
or a future rename on either side — and it fails if a structured event the
backend emits has no consumer case on the frontend (e.g. news_reaction).
"""

import os
import re
import typing

from conftest import REPO_ROOT

from backend.community import grammar
from backend.core.types import (
    AgentSpeechEvent,
    Conversation,
    ConversationEndedEvent,
    HeldAgainst,
    InfluenceRef,
    OpinionChangedEvent,
    RoundEndedEvent,
    SimulationEvent,
    TalkMatter,
    TalkOutcome,
    TalkReason,
    ThreadRef,
)
from backend.simulation.replay import EVENT_DELAYS

MESSAGES_TS = os.path.join(REPO_ROOT, "frontend", "src", "types", "messages.ts")
REDUCER_TS = os.path.join(REPO_ROOT, "frontend", "src", "hooks", "useWebSocket.ts")
PACING_TS = os.path.join(REPO_ROOT, "frontend", "src", "demo", "pacing.ts")


def _event_type_strings() -> list[str]:
    out = []
    for model in typing.get_args(SimulationEvent):
        field = model.model_fields.get("type")
        if field is not None and isinstance(field.default, str):
            out.append(field.default)
    return out


def test_every_backend_event_type_is_declared_on_the_frontend():
    msg_src = open(MESSAGES_TS, encoding="utf-8").read()
    missing = [t for t in _event_type_strings() if f'"{t}"' not in msg_src]
    assert not missing, f"event types not declared in messages.ts: {missing}"


def test_reducer_handles_the_user_visible_events():
    reducer_src = open(REDUCER_TS, encoding="utf-8").read()
    # These events drive visible state and MUST have an explicit reducer case
    # (not just the catch-all default that only appends to the events buffer).
    required = [
        "simulation_started",
        "simulation_ended",
        "round_started",
        "round_ended",
        "agent_moved",
        "opinion_changed",
        "agent_speech",
        "conversation_started",
        "conversation_ended",
        "world_clock_tick",
        "weather_changed",
        "relationship_update",
        "news_reaction",  # the previously-dropped structured reaction stream
        "ballot_cast",  # the ballot map behind the results moment
        "election_result",  # election night: per-town counts + the district roll-up
    ]
    missing = [e for e in required if f'case "{e}"' not in reducer_src]
    assert not missing, f"useWebSocket reducer missing cases: {missing}"


def test_no_legacy_snake_case_event_names_leak_to_frontend():
    """Guard against a regression to the original singular snake_case names."""
    msg_src = open(MESSAGES_TS, encoding="utf-8").read()
    legacy = [
        "agent_move",
        "speech_bubble",
        "opinion_change",
        "conversation_start",
        "round_advance",
        "news_injection",
    ]
    # These exact tokens, quoted as a type literal, must not reappear.
    leaked = [name for name in legacy if f'"{name}"' in msg_src]
    assert not leaked, f"legacy event names leaked back into messages.ts: {leaked}"


def test_additive_event_fields_are_declared_on_the_frontend():
    """Fields the scene now reads (sentiment, ballots, reactions) must exist in
    the TypeScript types so a rename on either side is caught here."""
    msg_src = open(MESSAGES_TS, encoding="utf-8").read()
    for field in ("sentiment", "decided_agent_ids", "emotional_response", "impact_on_vote"):
        assert field in msg_src, f"messages.ts no longer declares {field!r}"
    # A line names its conversation, and a conversation what each person kept.
    for field in ("conversation_id?: string | null", "takeaways?: Record<string, string>"):
        assert field in msg_src, f"messages.ts no longer declares {field!r}"
    # The campaign calendar (Calendar I): round_started/world_clock_tick days,
    # the run plan on simulation_started, and the election-night count.
    for field in ("weekday", "beat", "resumed_from_day", "per_town", "news_id"):
        assert field in msg_src, f"messages.ts no longer declares {field!r}"


def test_a_recording_keeps_the_same_time_on_both_sides():
    """The server and the zero-backend player each replay a recording from a
    table of their own. The two say the same thing about every event."""
    source = open(PACING_TS, encoding="utf-8").read()
    table = re.search(r"EVENT_DELAYS: Record<string, number> = \{\n(.*?)\n\};", source, re.S)
    assert table, "pacing.ts no longer declares EVENT_DELAYS"
    rows = re.findall(r"^\s*(\w+): ([\d.]+),", table.group(1), re.M)
    assert {event: float(seconds) for event, seconds in rows} == EVENT_DELAYS
    assert set(_event_type_strings()) <= set(EVENT_DELAYS), "an event with no pace of its own"


def _declared(name: str) -> str:
    """The body of one interface in messages.ts."""
    source = open(MESSAGES_TS, encoding="utf-8").read()
    match = re.search(rf"export interface {name} \{{\n(.*?)\n\}}", source, re.S)
    assert match, f"messages.ts no longer declares {name}"
    return match.group(1)


def test_a_conversation_is_declared_field_for_field():
    """Who took part and how, why they met, what each line did and what it did
    to them: every field the engine sends has a name on the other side."""
    for interface, models in {
        "Conversation": (Conversation, TalkReason, TalkMatter),
        "ConversationEndedEvent": (ConversationEndedEvent, TalkOutcome),
        "ThreadRef": (ThreadRef,),
        "AgentSpeechEvent": (AgentSpeechEvent,),
        "InfluenceRef": (InfluenceRef,),
        "OpinionChangedEvent": (OpinionChangedEvent, HeldAgainst),
        "RoundEndedEvent": (RoundEndedEvent,),
    }.items():
        body = _declared(interface)
        for model in models:
            for field in model.model_fields:
                assert re.search(rf"\b{field}\??:", body), f"{interface} does not declare {field}"


def test_the_new_fields_are_optional_so_old_recordings_still_read():
    new = {
        "AgentState": ["can_vote"],
        "Conversation": ["roles", "kind", "why", "matter", "thread_id"],
        "ConversationEndedEvent": ["town", "outcomes", "thread"],
        "AgentSpeechEvent": ["to", "turn", "move", "argument_id"],
        "InfluenceRef": ["argument_id", "how"],
        "OpinionChangedEvent": ["held_against"],
        "RoundEndedEvent": ["would_have_chosen"],
        "ElectionTally": ["cannot_vote"],
    }
    for interface, fields in new.items():
        body = _declared(interface)
        for field in fields:
            assert re.search(rf"^  {field}\?:", body, re.M), f"{interface}.{field} is not optional"


def test_every_move_the_engine_can_make_has_a_name_on_the_frontend():
    source = open(MESSAGES_TS, encoding="utf-8").read()
    union = re.search(r"export type TalkMove =\n(.*?);", source, re.S).group(1)
    declared = set(re.findall(r'"(\w+)"', union))
    assert declared == set(grammar.MOVES) | {"outside"}
