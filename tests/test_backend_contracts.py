"""
Backend behaviour / contract tests for the Township audit fixes.

Every test here asserts a fix that was NOT true before this audit pass:
  - unknown agent -> 404 (was 200 with an in-character error string)
  - LLM failure on chat -> 503 (was 200 with "[API Error: ...]" as the reply)
  - agent wire payload carries the living-world fields (was missing)
  - God's View actually re-forms opinion so opinion_shifts can populate (N1)
  - Town/District summaries expose failed_agents
  - transcribe / tts degrade to 503 when their credential is absent
  - simulation start (already running) -> 409, replay (no cache) -> 404
"""

import asyncio

import pytest
from conftest import FakeClient, load_nj11_scenario
from starlette.testclient import TestClient

from backend.core.event_bus import EventBus
from backend.core.types import AgentDefinition, DistrictSummary, TownSummary
from backend.core.wire import (
    agent_state_to_wire,
    district_summary_to_wire,
    initial_location,
    opinion_to_wire,
    town_summary_to_wire,
)
from backend.main import app
from backend.routes.chat import _trust_band
from backend.routes.player_state import PLAYER_CAPABILITY_HEADER
from backend.simulation.gods_view import GodsView
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.round_manager import RoundManager


def _first_agent_id() -> str:
    states = app.state.orchestrator.get_all_agent_states()
    for town_agents in states.values():
        if town_agents:
            return town_agents[0].agent_id
    raise RuntimeError("no agents loaded")


_PLAYER_HEADERS = {PLAYER_CAPABILITY_HEADER: "A" * 43}


# ── Route behaviour ────────────────────────────────────────────


def test_unknown_agent_returns_404():
    with TestClient(app) as c:
        r = c.post("/api/chat/this-agent-does-not-exist", json={"message": "hello", "user_id": "t"})
    assert r.status_code == 404
    assert r.json().get("error") == "agent_not_found"


def test_chat_llm_error_returns_503():
    agent_id = _first_agent_id()
    orig = app.state.anthropic_client
    fake = FakeClient(mode="error")
    app.state.anthropic_client = fake
    app.state.orchestrator.client = fake
    try:
        with TestClient(app) as c:
            r = c.post(
                f"/api/chat/{agent_id}",
                json={"message": "How's business?", "user_id": "t"},
                headers=_PLAYER_HEADERS,
            )
        assert r.status_code == 503
        assert r.json().get("error") == "llm_unavailable"
    finally:
        app.state.anthropic_client = orig
        app.state.orchestrator.client = orig


def test_chat_success_returns_trust_without_mutating_public_opinion():
    agent_id = _first_agent_id()
    agent = app.state.orchestrator.get_agent_state(agent_id)
    snapshot = list(agent.opinions)  # restore afterward (test mutates state)
    orig = app.state.anthropic_client
    fake = FakeClient(mode="normal")
    app.state.anthropic_client = fake
    app.state.orchestrator.client = fake
    try:
        with TestClient(app) as c:
            r = c.post(
                f"/api/chat/{agent_id}",
                json={
                    "message": "How's business?",
                    "user_id": "t",
                    "user_profile": {
                        "name": "Sam",
                        "town": "dover",
                        "top_concerns": ["healthcare"],
                    },
                },
                headers=_PLAYER_HEADERS,
            )
        assert r.status_code == 200
        data = r.json()
        assert data["response"]
        assert "trust" in data and "opinion_changed" in data
        assert data["relationship"]["trust"] == 4
        assert data["opinion"] == opinion_to_wire(agent.current_opinion)
        assert data["opinion_changed"] is False
        assert agent.opinions == snapshot
    finally:
        agent.opinions = snapshot
        app.state.anthropic_client = orig
        app.state.orchestrator.client = orig


class _Listening(FakeClient):
    """Remembers what it was told, not only which tools it was offered."""

    def __init__(self):
        super().__init__()
        self.told: list[tuple[str, str]] = []

    async def call_agent(self, system_prompt, messages, tools=None, **kwargs):
        self.told.append((system_prompt, messages[-1]["content"]))
        return await super().call_agent(system_prompt, messages, tools, **kwargs)


def _chat(path: str, body: dict) -> list[tuple[str, str]]:
    """(system prompt, message) of every call one chat request makes."""
    orig, fake = app.state.anthropic_client, _Listening()
    app.state.anthropic_client = app.state.orchestrator.client = fake
    try:
        with TestClient(app) as c:
            assert c.post(path, json=body).status_code == 200
    finally:
        app.state.anthropic_client = app.state.orchestrator.client = orig
    return fake.told


_EARLIER = [
    {"role": "user", "content": "How is the restaurant?"},
    {"role": "agent", "content": "Slow. People stay home."},
]
_SAM = {"name": "Sam", "town": "dover", "top_concerns": ["rent"]}


@pytest.mark.parametrize("path", ["/api/chat/carlos-restrepo", "/api/chat/auto/carlos-restrepo"])
def test_a_resident_is_reminded_of_what_was_said_a_minute_ago(path):
    body = {"message": "Why do they stay home?", "user_profile": _SAM}
    # The automatic chat also asks for the visitor's side, before the resident's.
    reply_to = 1 if "/auto/" in path else 0
    _, message = _chat(path, {**body, "conversation_history": _EARLIER})[reply_to]
    assert message.startswith(
        "Earlier in this conversation:\n"
        "Sam: How is the restaurant?\n"
        "You: Slow. People stay home.\n\n"
        "A person named Sam from Dover, who cares about rent, says: "
    )
    _, message = _chat(path, body)[reply_to]
    assert message.startswith("A person named Sam from Dover")
    assert "Earlier in this conversation" not in message


def test_the_chat_prompt_knows_who_the_resident_is():
    system, _ = _chat("/api/chat/sofia-ramirez", {"message": "Hello"})[0]
    for part in (
        "You cannot vote in this.",
        "- Maria Santos (friend): ",
        "Top concerns: DACA program future and path to citizenship; ",
        "Leaning: Undecided",
        "Immigration and ICE (",
        "say plainly that you are a fictional resident of a simulation",
    ):
        assert part in system, part
    system, _ = _chat("/api/chat/carlos-restrepo", {"message": "Hello"})[0]
    assert "You cannot vote in this." not in system


def test_auto_chat_first_provider_failure_is_generic_and_not_forwarded():
    agent_id = _first_agent_id()
    orig = app.state.anthropic_client
    fake = FakeClient(mode="error")
    app.state.anthropic_client = fake
    app.state.orchestrator.client = fake
    try:
        with TestClient(app) as c:
            response = c.post(
                f"/api/chat/auto/{agent_id}",
                json={
                    "user_profile": {"name": "Sam", "top_concerns": ["schools"]},
                    "conversation_history": [],
                },
            )
        assert response.status_code == 503
        assert response.json() == {
            "error": "llm_unavailable",
            "message": "Could not continue this conversation right now.",
        }
        assert "simulated outage" not in response.text
        assert len(fake.calls) == 1
    finally:
        app.state.anthropic_client = orig
        app.state.orchestrator.client = orig


def test_simulation_start_conflict_409():
    orch = app.state.orchestrator
    was = orch.is_running
    orch.is_running = True
    try:
        with TestClient(app) as c:
            r = c.post("/api/simulation/start", json={})
        assert r.status_code == 409
    finally:
        orch.is_running = was


def test_replay_missing_cache_404():
    # The default cache path resolves under <repo>/data and is not present.
    with TestClient(app) as c:
        r = c.post("/api/simulation/replay", json={"cache_path": "data/does_not_exist_cache.json"})
    assert r.status_code == 404


def test_transcribe_without_key_returns_503(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with TestClient(app) as c:
        r = c.post(
            "/api/transcribe", files={"audio": ("clip.webm", b"\x00\x01\x02\x03", "audio/webm")}
        )
    assert r.status_code == 503
    assert r.json().get("error") == "transcription_unavailable"


def test_tts_without_key_returns_503(monkeypatch):
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    with TestClient(app) as c:
        r = c.post("/api/tts", json={"text": "hello there", "voice_id": "21m00Tcm4TlvDq8ikWAM"})
    assert r.status_code == 503


# ── Wire-shape contracts ───────────────────────────────────────


def test_agent_wire_includes_living_world_fields():
    agent = app.state.orchestrator.get_agent_state(_first_agent_id())
    wire = agent_state_to_wire(agent)
    for key in ("idle_thoughts", "routine", "top_concerns", "relationships"):
        assert key in wire, f"agent_state_to_wire missing {key}"
    assert isinstance(wire["idle_thoughts"], list)
    assert isinstance(wire["routine"], list)
    assert isinstance(wire["top_concerns"], list)
    assert isinstance(wire["relationships"], dict)
    # The seeded personas all carry idle thoughts + a routine, so they must
    # reach the wire (this is the fix that revives the living-world feature).
    assert len(wire["idle_thoughts"]) > 0
    assert len(wire["routine"]) > 0


def _persona(routine: list[dict]) -> AgentDefinition:
    return AgentDefinition(
        name="Test Resident",
        town="dover",
        description="d",
        age=40,
        occupation="o",
        household="h",
        income_bracket="i",
        language="en",
        political_registration="unaffiliated",
        initial_lean="undecided",
        top_concerns=["taxes"],
        tools=["Discuss"],
        system_prompt="p",
        routine=routine,
    )


def test_initial_location_follows_the_routine_clock():
    routine = [
        {"time": "06:30", "location": "Public Housing", "activity": "wakes"},
        {"time": "08:00", "location": "La Finca Restaurant", "activity": "opens"},
        {"time": "14:30", "location": "Bodega Row", "activity": "coffee"},
        {"time": "21:00", "location": "Public Housing", "activity": "home"},
    ]
    defn = _persona(routine)
    assert initial_location(defn, (8, 0)) == "La Finca Restaurant"  # exactly on a stop
    assert initial_location(defn, (10, 15)) == "La Finca Restaurant"  # between stops
    assert initial_location(defn, (14, 30)) == "Bodega Row"
    # before the first stop the day wraps: still where last night ended
    assert initial_location(defn, (5, 0)) == "Public Housing"
    assert initial_location(defn, (23, 59)) == "Public Housing"
    assert initial_location(_persona([]), (8, 0)) == ""
    # the persona loader rejects malformed times, but a hand-built state
    # (model_construct skips validation) must degrade to "" rather than crash
    unvalidated = AgentDefinition.model_construct(routine=[{"time": "noon", "location": "x"}])
    assert initial_location(unvalidated, (8, 0)) == ""


def test_agent_wire_uses_routine_location_before_the_agent_has_moved():
    agent = app.state.orchestrator.get_agent_state("carlos-restrepo")
    assert agent is not None and agent.current_opinion is None
    assert agent_state_to_wire(agent)["location"] == agent.current_location
    assert agent_state_to_wire(agent, clock=(8, 0))["location"] == "La Finca Restaurant"
    assert agent_state_to_wire(agent, clock=(14, 30))["location"] == "Bodega Row"


def test_agents_roster_ships_routine_and_initial_location():
    """`/api/simulation/agents` records carry the living-world fields and a
    routine-resolved start location (Carlos opens La Finca at 08:00, the
    scenario's first round clock)."""
    with TestClient(app) as c:
        r = c.get("/api/simulation/agents", params={"town": "dover"})
    assert r.status_code == 200
    dover = r.json()["agents"]["dover"]
    carlos = next(a for a in dover if a["agent_id"] == "carlos-restrepo")
    assert carlos["id"] == "carlos-restrepo"
    assert carlos["location"] == "La Finca Restaurant"
    assert isinstance(carlos["routine"], list) and carlos["routine"]
    assert isinstance(carlos["relationships"], dict)
    assert carlos["relationships"].get("tom-kowalski") == "friend"
    assert isinstance(carlos["idle_thoughts"], list) and carlos["idle_thoughts"]
    assert isinstance(carlos["top_concerns"], list) and carlos["top_concerns"]
    for key in (
        "description",
        "age",
        "political_registration",
        "initial_lean",
        "language",
        "name",
        "occupation",
    ):
        assert key in carlos, f"roster record lost {key}"
    # every Dover resident's routine starts before 08:00, so nobody is
    # reported at the orchestrator's placeholder landmark
    assert all(a["location"] for a in dover)


def test_trust_band_boundaries_match_frontend_contract():
    assert _trust_band(-31) == "hostile"
    assert _trust_band(-30) == "guarded"
    assert _trust_band(0) == "warming"
    assert _trust_band(50) == "warming"
    assert _trust_band(51) == "friend"


def test_summaries_expose_failed_agents():
    ts = TownSummary(
        town="dover",
        opinion_distribution={"mejia": 2, "hathaway": 1, "bond": 0, "undecided": 1},
        top_issues=[{"issue": "healthcare", "importance": 0.8}],
        agent_summaries=[],
        total_conversations=3,
        rounds_completed=5,
        failed_agents=1,
    )
    tw = town_summary_to_wire(ts)
    assert tw.get("failed_agents") == 1

    ds = DistrictSummary(
        by_town={"dover": ts},
        consensus_zones=[],
        fault_lines=[],
        prediction={"mejia": 50.0, "hathaway": 25.0, "bond": 0.0, "undecided": 25.0},
        total_agents=4,
        total_conversations=3,
        total_cost=0.0,
        failed_agents=1,
    )
    dw = district_summary_to_wire(ds)
    assert dw.get("failed_agents") == 1


# ── God's View actually re-forms opinion (Phase-3 finding N1) ───


def test_god_view_reaction_appends_a_new_opinion():
    """A fresh orchestrator + fake client: an impactful injection must append a
    second Opinion (so gods_view.py opinion_shifts can ever be non-empty)."""
    fake = FakeClient(mode="normal")
    orch = SimulationOrchestrator(
        anthropic_client=fake,
        event_bus=EventBus(),
        scenario=load_nj11_scenario(),
    )
    agent = None
    for town_agents in orch.get_all_agent_states().values():
        if town_agents:
            agent = town_agents[0]
            break
    assert agent is not None
    before = len(agent.opinions)
    ctx = RoundManager(fake, orch.event_bus, orch.scenario).ctx
    asyncio.run(GodsView(ctx).react(agent, "ICE raids increase 50% across Morris County."))
    # ReactToNews returns impact='changes_mind' (!= no_effect) -> FormOpinion runs
    # -> a new opinion is appended. Before the fix this stayed flat at `before`.
    assert len(agent.opinions) == before + 1
