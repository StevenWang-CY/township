"""Campaign runs end to end on the mock: beats, ballots, results, rollups,
checkpoints + resume, what a failed call costs, the budget guard, and the
API's calendar surface. That a resumed run is the run it would have been is
held to the letter in ``test_determinism.py``."""

from __future__ import annotations

import asyncio
import json
import logging
import time

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario
from fastapi.testclient import TestClient

from backend.core.event_bus import EventBus
from backend.core.types import CivicAgentState
from backend.providers.mock import MockProvider
from backend.simulation import district, orchestrator, tally
from backend.simulation.budget import DEFAULT_MEAN_COST_USD, BudgetGuard, usual_cost
from backend.simulation.control import hearing_time
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.run_record import restore_states


@pytest.fixture()
def runs_dir(monkeypatch, tmp_path):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "simulation_cache.json"))
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    return tmp_path / "runs"


def _orch():
    return SimulationOrchestrator(
        anthropic_client=MockProvider(), event_bus=EventBus(), scenario=load_nj11_scenario()
    )


def _millbrook(provider=None):
    return SimulationOrchestrator(provider or MockProvider(), EventBus(), load_millbrook_scenario())


def _types(bus: EventBus) -> list[str]:
    return [getattr(e, "type", "?") for e in bus.get_event_log()]


def test_four_day_campaign_has_election_day_results_and_rollups(runs_dir):
    orch = _orch()
    district = asyncio.run(orch.run_full_simulation(preset="campaign", days=4))
    log = orch.event_bus.get_event_log()
    started = [e for e in log if e.type == "round_started" and e.town == "dover"]
    assert started[0].preset == "campaign" and started[0].day is not None and started[0].weekday
    assert {e.beat for e in started if e.date == "2026-04-16"} == {
        "early",
        "midday",
        "evening",
        "night",
    }
    ballots = [e for e in log if e.type == "ballot_cast"]
    voters = {a.agent_id for v in orch.agent_states.values() for a in v if a.definition.can_vote}
    assert sorted(b.agent_id for b in ballots) == sorted(voters)
    assert {b.round for b in ballots} <= {e.round for e in started if e.date == "2026-04-16"}
    results = [e for e in log if e.type == "election_result"]
    assert len(results) == len(orch.agent_states) + 1
    district_result = next(e for e in results if e.town is None)
    assert district_result.district["eligible"] == len(ballots)
    assert district.election is not None and district.election["mode"] == "ballots"
    # Stances freeze after the ballot: no opinion_changed after a resident voted.
    voted_round = {b.agent_id: b.round for b in ballots}
    late = [
        e
        for e in log
        if e.type == "opinion_changed" and e.round and e.round > voted_round.get(e.agent_id, 10**9)
    ]
    assert late == []
    # The morning after names the district winner in every town.
    after = [
        e for e in log if e.type == "news_injected" and (e.news_id or "").startswith("result-")
    ]
    assert after and len({e.headline for e in after}) == 1
    # A rollup per day and a checkpoint, and the run dir carries them.
    assert orch.last_run_dir is not None
    days = sorted(p.name for p in (orch.last_run_dir / "days").glob("*.json"))
    cps = [p.name for p in (orch.last_run_dir / "checkpoints").iterdir()]
    # Only the latest checkpoint is ever read, so only that one is kept.
    assert days == ["18.json", "19.json", "20.json", "21.json", "22.json"]
    assert cps == ["day-22.json"]
    summary = json.loads((orch.last_run_dir / "summary.json").read_text())
    assert summary["preset"] == "campaign" and summary["days"] == 5 and summary["plan"]


def test_resume_continues_from_the_latest_checkpoint(runs_dir):
    first = _orch()
    asyncio.run(
        first.run_full_simulation(preset="campaign", days=3, until_election=True, num_rounds=6)
    )
    run_dir = first.last_run_dir
    assert run_dir is not None
    checkpoint = SimulationOrchestrator.load_checkpoint(run_dir)
    assert checkpoint["day"] is not None and checkpoint["agent_states"]
    resumed = _orch()
    asyncio.run(
        resumed.run_full_simulation(
            preset="campaign", days=3, until_election=True, resume=checkpoint
        )
    )
    started = [e for e in resumed.event_bus.get_event_log() if e.type == "simulation_started"]
    assert started[0].resumed_from_day == checkpoint["day"]
    assert started[0].towns == list(first.agent_states)
    assert set(resumed.agent_states) == set(first.agent_states)
    days_run = {e.day for e in resumed.event_bus.get_event_log() if e.type == "round_started"}
    assert min(days_run) == checkpoint["day"] + 1
    # The persisted run stitches the two halves into one stream. That it was
    # picked up is for whoever was there; a reader is told of one beginning.
    events = json.loads((run_dir / "events.json").read_text())["events"]
    assert [n for n, e in enumerate(events) if e["type"] == "simulation_started"] == [0]
    assert events[0]["run_id"] == run_dir.name and events[0]["resumed_from_day"] is None
    assert any(e["type"] == "election_result" for e in events)
    # Whoever comes in now is told the first days as well.
    told = [json.loads(message) for message in resumed.event_bus._ws_run_history]
    assert next(e for e in told if e["type"] == "round_started")["day"] < checkpoint["day"]
    assert [e["resumed_from_day"] for e in told if e["type"] == "simulation_started"] == [
        None,
        checkpoint["day"],
    ]


def test_a_campaign_longer_than_the_authored_one_can_be_picked_up(runs_dir):
    """Its first days are numbered 0, -1, -2, and so are its files."""
    first = _millbrook()
    asyncio.run(first.run_full_simulation(4, preset="campaign", days=14))
    checkpoint = SimulationOrchestrator.load_checkpoint(first.last_run_dir)
    assert (checkpoint["day"], checkpoint["days"]) == (-2, 14)
    assert [r["day"] for r in checkpoint["rollups"]] == [-3, -2]
    again = _millbrook()
    asyncio.run(again.run_full_simulation(7, resume=checkpoint))
    played = [e.round for e in again._last_run_events if e.type == "round_started"]
    assert sorted(set(played)) == [4, 5, 6]


def test_a_clock_is_a_clock_however_it_is_written(runs_dir):
    """The loader takes "7:30", which as a word comes after "18:00"."""
    scenario = load_millbrook_scenario()
    for beats in scenario.campaign.beats.values():
        for beat in beats:
            beat.clock = beat.clock.removeprefix("0")
    asked = {"preset": "campaign", "days": 3}
    first = SimulationOrchestrator(MockProvider(), EventBus(), scenario)
    asyncio.run(first.run_full_simulation(5, **asked))
    assert [spec.clock for spec in first.plan[2:]] == ["7:30", "12:30", "18:00"]
    again = SimulationOrchestrator(MockProvider(), EventBus(), scenario)
    checkpoint = SimulationOrchestrator.load_checkpoint(first.last_run_dir)
    asyncio.run(again.run_full_simulation(7, resume=checkpoint, **asked))
    played = {e.round for e in again._last_run_events if e.type == "round_started"}
    assert played == {5, 6}


def test_there_is_no_going_on_with_a_run_that_is_over(runs_dir):
    done = _millbrook()
    asyncio.run(done.run_full_simulation(preset="campaign", days=1))
    log = (done.last_run_dir / "events.json").read_bytes()
    checkpoint = SimulationOrchestrator.load_checkpoint(done.last_run_dir)
    with pytest.raises(ValueError, match="nothing left"):
        asyncio.run(_millbrook().run_full_simulation(resume=checkpoint))
    with pytest.raises(ValueError, match="different scenario"):
        asyncio.run(_orch().run_full_simulation(resume=checkpoint))
    with pytest.raises(ValueError, match="calendar has changed"):
        asyncio.run(_millbrook().run_full_simulation(resume={**checkpoint, "day": 3}))
    assert (done.last_run_dir / "events.json").read_bytes() == log


def test_a_run_that_died_over_its_last_page_can_still_be_written_up(runs_dir):
    """Everything has been played and paid for. Only the account is missing."""
    done = _millbrook()
    asyncio.run(done.run_full_simulation(preset="campaign", days=1))
    written, recap = done.last_run_dir / "summary.json", done.last_recap
    written.unlink()
    again = _millbrook()
    checkpoint = SimulationOrchestrator.load_checkpoint(done.last_run_dir)
    asyncio.run(again.run_full_simulation(resume=checkpoint))
    assert again.last_recap == recap and written.is_file()


def test_a_picked_up_run_takes_back_the_account_of_where_it_stopped(runs_dir):
    """The page looks for the account as soon as a run ends, and never again."""
    first = _millbrook()
    asyncio.run(first.run_full_simulation(2, preset="campaign", days=2))
    account = first.last_run_dir / "summary.json"
    assert json.loads(account.read_text())["days"] == 0, "it did not get through its first day"
    again, found = _millbrook(), []

    async def look(_event):
        found.append(account.exists())

    again.event_bus.subscribe("simulation_ended", look)
    checkpoint = SimulationOrchestrator.load_checkpoint(first.last_run_dir)
    asyncio.run(again.run_full_simulation(resume=checkpoint))
    assert found == [False]
    assert json.loads(account.read_text())["days"] == 3


@pytest.mark.parametrize("legacy", [False, True])
def test_single_town_campaign_resume_preserves_the_original_scope(runs_dir, legacy):
    first = _orch()
    asyncio.run(
        first.run_single_town("dover", preset="campaign", days=3, until_election=True, num_rounds=6)
    )
    assert first.last_run_dir is not None
    checkpoint = SimulationOrchestrator.load_checkpoint(first.last_run_dir)
    assert checkpoint["towns"] == ["dover"]
    assert list(checkpoint["agent_states"]) == ["dover"]
    if legacy:
        # Previously the checkpoint included every initialized town, although
        # its persisted run envelope declared Dover alone.
        checkpoint.pop("towns")
        checkpoint["agent_states"] = {
            town: [agent.model_dump(mode="json") for agent in agents]
            for town, agents in first.agent_states.items()
        }
    resumed = _orch()
    asyncio.run(
        resumed.run_full_simulation(
            preset="campaign", days=3, until_election=True, resume=checkpoint
        )
    )
    assert list(resumed.agent_states) == ["dover"]
    events = resumed._last_run_events
    started = next(event for event in events if event.type == "simulation_started")
    assert started.towns == ["dover"]
    roster = {agent["id"] for agent in started.agents}
    assert roster == {agent.agent_id for agent in first.agent_states["dover"]}
    for event in events:
        if event.type in {"agent_moved", "agent_speech", "ballot_cast"}:
            assert event.agent_id in roster
            assert event.town == "dover"
        elif event.type == "round_started":
            assert event.town == "dover"
    assert any(event.type == "ballot_cast" for event in events)
    voters = [a for a in resumed.agent_states["dover"] if a.definition.can_vote]
    assert resumed.district_summary.election["district"]["eligible"] == len(voters)
    assert resumed.last_run_dir is not None
    continued = SimulationOrchestrator.load_checkpoint(resumed.last_run_dir)
    assert continued["towns"] == ["dover"]
    assert list(continued["agent_states"]) == ["dover"]


@pytest.mark.parametrize("legacy", [False, True])
@pytest.mark.parametrize("scope", [[], ["unknown"], ["dover", "dover"], ["montclair"], None])
def test_checkpoint_rejects_scope_without_valid_stored_membership(scope, legacy):
    orch = _orch()
    checkpoint = {
        "scenario_id": orch.scenario.id,
        "agent_states": {
            "dover": [agent.model_dump(mode="json") for agent in orch.agent_states["dover"]]
        },
    }
    if legacy:
        checkpoint["events"] = [{"type": "simulation_started", "towns": scope}]
    else:
        checkpoint["towns"] = scope
    with pytest.raises(ValueError, match="checkpoint town scope"):
        restore_states(checkpoint, orch.scenario, logging.getLogger("test"))


def test_legacy_checkpoint_without_scope_evidence_retains_stored_towns(caplog):
    orch = _orch()
    stored_towns = ["dover", "montclair"]
    checkpoint = {
        "scenario_id": orch.scenario.id,
        "agent_states": {
            town: [agent.model_dump(mode="json") for agent in orch.agent_states[town]]
            for town in stored_towns
        },
    }
    states = restore_states(checkpoint, orch.scenario, logging.getLogger("test"))
    assert list(states) == stored_towns
    assert "Checkpoint has no run scope" in caplog.text


class _PaidProvider(MockProvider):
    """The mock, but every call costs money."""

    provider_name = "paid"

    async def call_agent(self, *args, **kwargs):
        result = await super().call_agent(*args, **kwargs)
        self._usage.record(cost=0.05)
        return result


def test_budget_guard_stops_a_paid_run_cleanly(runs_dir):
    orch = SimulationOrchestrator(
        anthropic_client=_PaidProvider(), event_bus=EventBus(), scenario=load_nj11_scenario()
    )
    asyncio.run(orch.run_full_simulation(preset="campaign", days=3, budget_usd=3.0))
    assert orch.stopped_reason == "budget"
    # The page says what an hour in town costs, and nobody is told it is free.
    budget = orch.status_dict()["budget"]
    assert budget["limit"] == 3.0 and budget["estimate_per_beat"] > 0
    ended = [e for e in orch.event_bus.get_event_log() if e.type == "simulation_ended"]
    assert ended and ended[0].summary["stopped_reason"] == "budget"
    assert orch.last_run_dir is not None  # persisted normally


def test_budget_guard_never_trips_for_free_providers():
    guard = BudgetGuard(1.0, MockProvider())
    assert guard.should_stop(500) is False
    guard2 = BudgetGuard(None, MockProvider())
    assert guard2.limit is None and guard2.should_stop(10**6) is False


def test_the_guard_looks_before_the_first_beat_too(runs_dir):
    """Millbrook's first morning is about sixteen calls."""
    town = _millbrook(_PaidProvider())
    asyncio.run(town.run_full_simulation(preset="campaign", budget_usd=0.1))
    assert town.client.get_usage_report()["total_calls"] == 0
    assert (town.stopped_reason, town.stopped_at) == ("budget", None)
    assert [e.type for e in town._last_run_events] == ["simulation_started", "simulation_ended"]
    # Nothing has happened, so there is nothing to keep.
    assert town.last_run_dir is None and not runs_dir.exists()


class _SignedOut(MockProvider):
    """A provider whose owner has to do something before it answers again."""

    signed_in = False

    async def call_agent(self, *args, **kwargs):
        if self.signed_in:
            return await super().call_agent(*args, **kwargs)
        return {"text": "", "tool_use": None, "stop_reason": "error", "error": "signed out"}

    def status(self):
        return {"needs_owner": None if self.signed_in else "somebody has to sign in"}


def test_a_run_does_not_go_on_without_a_model(runs_dir):
    """The written residents would be silent for three weeks. It tries for an
    hour, says why it stopped, and can be picked up."""
    town = _millbrook(_SignedOut())
    asyncio.run(town.run_full_simulation(preset="campaign", days=2))
    assert town.stopped_reason == "signed_out"
    assert {s.round for s in town._beat_plan.beats[:1]} == {town.stopped_at["round"]}
    assert town.status_dict()["stopped_reason"] == "signed_out"
    ending = [e for e in town.event_bus.get_event_log() if e.type == "simulation_ended"][-1]
    assert ending.summary["stopped_reason"] == "signed_out"


def test_the_guard_does_not_guess_that_every_model_is_as_dear_as_the_measured_one():
    assert usual_cost("claude-sonnet-4-5-20250929") == DEFAULT_MEAN_COST_USD
    assert usual_cost("gpt-4.1-mini") < DEFAULT_MEAN_COST_USD / 5
    assert usual_cost("a model nobody has a price for") == DEFAULT_MEAN_COST_USD

    class OnThisMachine(MockProvider):
        provider_name = "ollama"

    assert not BudgetGuard(0.01, OnThisMachine()).should_stop(500)


def test_a_stopped_campaign_goes_on_by_its_name_alone(monkeypatch, runs_dir):
    """All a client has to know is the run id: the calendar is the run's own."""
    from backend.main import app

    first = _millbrook()
    asyncio.run(first.run_full_simulation(4, preset="campaign", days=2, until_election=True))
    run_id = first.last_run_dir.name
    town = _millbrook()
    for name, value in (
        ("orchestrator", town),
        ("event_bus", town.event_bus),
        ("scenario", town.scenario),
        ("anthropic_client", town.client),
    ):
        monkeypatch.setattr(app.state, name, value)
    with TestClient(app) as client:
        started = client.post("/api/simulation/start", json={"resume": run_id})
        assert started.status_code == 200
        assert started.json() == {
            "status": "started",
            "num_rounds": 7,
            "preset": "campaign",
            "towns": ["harlow-crossing", "millbrook-village"],
            "total_agents": 38,
            "resumed_from": run_id,
        }
        while client.get("/api/simulation/status").json()["is_running"]:
            time.sleep(0.05)
        played = [e.round for e in town._last_run_events if e.type == "round_started"]
        assert sorted(set(played)) == [4, 5, 6]
        account = client.get(f"/api/runs/{run_id}").json()
        assert (account["preset"], account["days"], len(account["plan"])) == ("campaign", 2, 7)

        def refused(**body) -> tuple[int, str]:
            answer = client.post("/api/simulation/start", json=body)
            return answer.status_code, answer.json()["message"]

        assert refused(resume=run_id) == (400, "there is nothing left of this run to play")
        assert refused(resume=run_id, town="millbrook-village")[0] == 400
        status, message = refused(resume="20260101-000000-nobody")
        assert status == 404
        # A one-day run has no checkpoint. The answer says so, and not where.
        one_day = _millbrook()
        asyncio.run(one_day.run_full_simulation(1))
        status, message = refused(resume=one_day.last_run_dir.name)
        assert status == 404 and str(runs_dir) not in message


def test_api_exposes_the_calendar_and_validates_presets(monkeypatch, runs_dir):
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    from backend.main import app

    with TestClient(app) as client:
        scenario = client.get("/api/scenario").json()
        assert scenario["presets"] == ["quick", "campaign"]
        assert scenario["campaign"]["election_date"] == "2026-04-16"
        assert scenario["campaign"]["total_rounds"] >= 60
        assert [r["round"] for r in scenario["round_plan"]] == [0, 1, 2, 3, 4]
        bad = client.post("/api/simulation/start", json={"preset": "weekly"})
        assert bad.status_code == 422
        status = client.get("/api/simulation/status").json()
        for key in ("preset", "day", "beat", "paused", "speed", "budget", "stopped_reason"):
            assert key in status
        assert client.post("/api/simulation/pause").status_code == 409
        assert client.post("/api/simulation/speed", json={"multiplier": 4}).json()["speed"] == 4


def test_a_live_beat_lasts_as_long_as_its_longest_conversation(runs_dir):
    line = "Nell: Everybody I know has an opinion about that bridge, and nobody has a hammer."
    short, long = hearing_time(line), hearing_time("\n".join([line] * 4))
    assert 6 < short < 10 and 18 < long < 28
    assert hearing_time("Nell: \nWalt: ") == 0.0  # only gestures
    orch = _orch()
    asyncio.run(orch.run_full_simulation(2))
    assert orch._beat_length(orch.plan[1]) == 0.0, "nobody waits in a headless run"
    orch.beat_pause_s = 6.0
    assert orch._beat_length(orch.plan[1]) > 6.0


def test_every_town_is_given_the_time_of_the_longest_conversation_anywhere(runs_dir, monkeypatch):
    monkeypatch.setattr(orchestrator, "hearing_time", lambda dialogue: 0.6)
    town, began = _millbrook(), {}
    town.beat_pause_s = 0.2

    async def note(event):
        began.setdefault(event.round, []).append(time.monotonic())

    town.event_bus.subscribe("round_started", note)
    asyncio.run(town.run_full_simulation(3))
    first, second, third = (min(began[n]) for n in range(3))
    # A busy machine takes a while to get going, which the beat is charged for.
    assert second - first > 0.1, "people only say where they start"
    assert third - second > 0.4, "and now they talk"
    # Every town begins the hour with the others.
    assert all(len(hour) == 2 and max(hour) - min(hour) < 0.4 for hour in began.values())


# ── Whoever a call fails ───────────────────────────────────────────────────


class _Fails(MockProvider):
    """The mock, except that it fails one resident, once, when they are asked
    for one thing: the ``after``-th time it comes up."""

    def __init__(self, resident, tool: str, after: int = 0) -> None:
        super().__init__()
        self.resident, self.tool, self.after = resident, tool, after

    async def call_agent(self, system_prompt, messages, tools=None, *args, **kwargs):
        asked = [tool["name"] for tool in tools or []]
        if self.tool in asked and system_prompt.startswith(self.resident.system_prompt):
            self.after -= 1
            if self.after == -1:
                return {"text": "", "tool_use": None, "stop_reason": "error", "error": "busy"}
        return await super().call_agent(system_prompt, messages, tools, *args, **kwargs)


def _dana(scenario):
    return next(
        d for people in scenario.agents.values() for d in people if d.name == "Dana Whitcomb"
    )


@pytest.mark.parametrize(
    ("tool", "after"), [("Discuss", 0), ("ReactToNews", 0), ("FormOpinion", 1)]
)
def test_a_failed_call_costs_an_hour_and_not_the_campaign(runs_dir, tool, after):
    scenario = load_millbrook_scenario()
    provider = _Fails(_dana(scenario), tool, after)
    town = SimulationOrchestrator(provider, EventBus(), scenario)
    out, dana = [], town.get_agent_state

    async def note(event):
        if dana("dana-whitcomb").state == CivicAgentState.ERROR:
            out.append(event.round)

    town.event_bus.subscribe("round_ended", note)
    asyncio.run(town.run_full_simulation(preset="campaign", days=4))
    assert provider.after < 0 and len(set(out)) == 1, "she was out for one hour"
    dana = dana("dana-whitcomb")
    assert any(o.round_number > out[0] for o in dana.opinions)
    assert any(c.round_number > out[0] for c in dana.conversations)
    assert dana.ballot is not None
    assert town.district_summary.failed_agents == 0


def test_whoever_could_not_be_reached_at_the_start_starts_an_hour_later(runs_dir):
    scenario = load_millbrook_scenario()
    town = SimulationOrchestrator(_Fails(_dana(scenario), "FormOpinion"), EventBus(), scenario)
    asyncio.run(town.run_full_simulation(preset="campaign", days=2))
    said = [
        e
        for e in town._last_run_events
        if e.type == "opinion_changed" and e.agent_id == "dana-whitcomb"
    ]
    assert (said[0].round, said[0].trigger.kind, said[0].old_opinion) == (1, "seed", None)
    assert said[0].new_opinion.candidate == _dana(scenario).initial_lean
    assert town.get_agent_state("dana-whitcomb").ballot is not None


def test_a_failed_call_on_the_day_itself_does_not_cost_the_vote(runs_dir):
    """On the one-day plan people talk, say where they stand and vote in the
    same hour. The ballot comes out of their own ledger, not out of a model."""
    scenario = load_nj11_scenario()
    carlos = next(d for d in scenario.agents["dover"] if d.name == "Carlos Restrepo")
    # He says where he starts, and has three read-outs after that.
    town = SimulationOrchestrator(_Fails(carlos, "FormOpinion", 3), EventBus(), scenario)
    asyncio.run(town.run_single_town("dover"))
    agent = town.get_agent_state("carlos-restrepo")
    assert agent.opinions[-1].round_number < 4 and agent.ballot is not None


def test_a_town_that_falls_over_is_back_the_next_hour(runs_dir, monkeypatch):
    town = _millbrook()
    converse = orchestrator.RoundManager.converse

    async def once(self, name, here, spec, plan):
        if name == "harlow-crossing" and spec.round == 1:
            raise RuntimeError("something nobody thought of")
        return await converse(self, name, here, spec, plan)

    monkeypatch.setattr(orchestrator.RoundManager, "converse", once)
    asyncio.run(town.run_full_simulation(preset="campaign", days=2))
    events = town._last_run_events
    ended = {(e.town, e.round) for e in events if e.type == "round_ended"}
    beats = {(name, n) for name in town.agent_states for n in range(len(town.plan))}
    assert beats - ended == {("harlow-crossing", 1)}
    announced = next(e.district for e in events if e.type == "election_result" and not e.town)
    assert announced == town.district_summary.election["district"]


def test_the_count_does_not_depend_on_who_answers_the_morning_after():
    town = _millbrook()
    people = town.agent_states["harlow-crossing"]
    voters = [a for a in people if a.definition.can_vote]
    asyncio.run(town.run_full_simulation(preset="campaign", days=1))
    people = town.agent_states["harlow-crossing"]
    announced = tally.election(town.scenario, people)
    assert announced["eligible"] == len(voters)
    for agent in people:
        agent.state = CivicAgentState.ERROR
    assert tally.election(town.scenario, people) == announced


def test_opinions_are_never_added_to_votes():
    votes = {"mode": "ballots", "tally": {"a": 3, "b": 5}, "turnout": 0.8, "eligible": 10}
    views = {"mode": "straw_poll", "tally": {"a": 9, "b": 0}, "turnout": 0.0, "eligible": 12}
    whole = district.election_of({"here": votes, "there": views})
    assert whole["tally"] == {"a": 3, "b": 5} and whole["winner"] == "b"
    assert whole["eligible"] == 22
    assert district.election_of({"there": views})["tally"] == {"a": 9, "b": 0}


# ── Who is asked when ──────────────────────────────────────────────────────


class _Slow(MockProvider):
    async def call_agent(self, *args, **kwargs):
        await asyncio.sleep(0.002)
        return await super().call_agent(*args, **kwargs)


def test_nobody_is_asked_where_they_stand_while_anybody_is_still_talking(runs_dir):
    """A visitor is read out by the town they live in, which knows nothing of
    the talk they are having in another one."""
    town = SimulationOrchestrator(_Slow(), EventBus(), load_nj11_scenario())
    asyncio.run(town.run_full_simulation())
    talks, over, asked, visitors = {}, set(), set(), 0
    for event in town._last_run_events:
        if event.type == "conversation_started":
            talk = event.conversation
            talks[talk.id] = talk.round
            assert talk.round not in asked
            visitors += any(
                town.get_agent_state(i).definition.town != talk.town for i in talk.participants
            )
        elif event.type == "conversation_ended":
            over.add(event.conversation_id)
            assert talks[event.conversation_id] not in asked
        elif event.type == "opinion_changed" and event.trigger.kind != "seed":
            asked.add(event.round)
            cited = [i.ref.removeprefix("conv:") for i in event.influences if "conv:" in i.ref]
            assert set(cited) <= over, f"{event.agent_name} cites a talk that is still going on"
    assert asked and visitors
