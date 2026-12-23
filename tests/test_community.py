"""Community II: presence and trips. People are always somewhere: a routine
stop in another town is a commute, an event draws visitors, an errand or an old
friend is worth the trip. Talk and headlines happen where people are, while
seeds, opinions, ballots and summaries stay with the home town."""

from __future__ import annotations

import asyncio

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario

from backend.core.event_bus import EventBus
from backend.core.scenario import RoundSpec
from backend.providers.mock import MockProvider
from backend.simulation import constants as C
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.presence import Presence
from backend.simulation.round_manager import RoundManager


class World:
    def __init__(self, scenario) -> None:
        self.scenario, self.bus = scenario, EventBus()
        self.orch = SimulationOrchestrator(MockProvider(), self.bus, scenario)
        self.states = self.orch.agent_states
        self.manager = RoundManager(self.orch.client, self.bus, scenario)
        self.presence = Presence(scenario, self.manager.ctx.directory, self.manager.ctx.mind)

    def settle(self, spec, plan=None):
        return self.presence.settle(spec, self.states, plan or [spec])

    async def seed(self) -> None:
        seed = _spec(0, "07:30", ["seed"], day=1)
        for town, states in self.states.items():
            await self.manager.run_town_round(town, states, seed, 3)

    async def visit(self, visitor, host, beat):
        """Put someone in another town and play one beat there."""
        visitor.current_town = host
        here = sorted([*self.states[host], visitor], key=lambda a: a.agent_id)
        return await self.manager.run_town_round(host, self.states[host], beat, 3, present=here)


@pytest.fixture()
def world(monkeypatch):
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    return World(load_nj11_scenario())


def _commuter(world):
    """A resident whose routine crosses a town line, with the stop's clock."""
    for town, states in world.states.items():
        for agent in states:
            for entry in agent.definition.routine:
                if ": " in entry["location"]:
                    host, stop = entry["location"].split(": ", 1)
                    return agent, town, host, stop, entry["time"]
    pytest.skip("no commuter in the committed neighbors")


def _spec(round_num, clock, phases, **kw):
    return RoundSpec(round=round_num, clock=clock, phases=phases, **kw)


def _voice(world, town):
    return next(a for a in world.states[town] if a.definition.tier == "voice")


# ── Commutes and events ────────────────────────────────────────────────────


def test_a_stop_in_another_town_is_a_commute(world):
    agent, home, host, stop, clock = _commuter(world)
    here, moves = world.settle(_spec(1, clock, ["converse"], day=1, date="2026-03-27"))
    assert agent in here[host] and agent not in here[home]
    assert agent.current_town == host and agent.current_location == stop
    assert [
        (m.town, m.home_town, m.to_location) for m in moves if m.agent_id == agent.agent_id
    ] == [(host, home, stop)]
    # Everyone is in exactly one town.
    ids = [a.agent_id for people in here.values() for a in people]
    assert len(ids) == len(set(ids)) == sum(len(v) for v in world.states.values())


def test_seeds_opinions_and_ballots_happen_at_home(world):
    agent, home, _, _, clock = _commuter(world)
    for phases in (["seed"], ["seed", "converse"], ["opinion"], ["vote"], ["reflect"]):
        here, _ = world.settle(_spec(1, clock, phases, day=1))
        for town, states in world.states.items():
            assert here[town] == sorted(states, key=lambda a: a.agent_id)
        assert agent.current_town == home


def test_market_mornings_keep_everyone_home(world):
    agent, home, _, _, clock = _commuter(world)
    market = {"kind": "market", "host_town": home, "label": "Farmers market"}
    here, _ = world.settle(_spec(2, clock, ["converse"], day=2, event=market))
    assert agent in here[home]


def test_an_event_draws_two_voices_and_three_neighbors_from_every_other_town(world):
    debate = {"kind": "debate", "host_town": "montclair", "label": "Debate night in Montclair"}
    # Early enough that nobody is at a job in another town as well.
    spec = _spec(5, "05:00", ["converse"], day=3, event=debate)
    here, moves = world.settle(spec)
    by_town: dict[str, list] = {}
    for a in here["montclair"]:
        by_town.setdefault(a.definition.town, []).append(a)
    by_town.pop("montclair")
    assert set(by_town) == set(world.states) - {"montclair"}
    for town, group in by_town.items():
        assert sum(a.definition.tier == "voice" for a in group) == 2, town
        assert sum(a.definition.tier == "neighbor" for a in group) == 3, town
    # They go straight to where it is being held.
    assert {m.to_location for m in moves if m.town == "montclair"} == {"Town Hall"}
    again, _ = world.settle(spec)
    assert [a.agent_id for a in again["montclair"]] == [a.agent_id for a in here["montclair"]]


def test_people_leave_and_come_home_again(world):
    """A change of town is a world event: one move out when they leave, one
    back when the beat brings them home, even if they never say a word."""
    agent, home, host, stop, clock = _commuter(world)
    _, out = world.settle(_spec(1, clock, ["converse"], day=1))
    _, back = world.settle(_spec(2, "18:30", ["opinion"], day=1))
    moves = [m for m in [*out, *back] if m.agent_id == agent.agent_id]
    assert [m.town for m in moves] == [host, home]
    assert all(m.home_town == home for m in moves)
    assert moves[1].from_location == stop
    names = {lm["name"] for lm in world.scenario.towns[home]["landmarks"]}
    assert moves[1].to_location in names and agent.current_location == moves[1].to_location
    # Nobody moves twice.
    assert world.settle(_spec(3, "18:30", ["opinion"], day=1))[1] == []


# ── Errands and old friends ────────────────────────────────────────────────


def test_an_errand_in_the_next_town_is_worth_the_trip(monkeypatch):
    """Dana means to hear Gordon out, and Gordon lives across the river. He is a
    popular man, so it may take her more than one afternoon."""
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    monkeypatch.setattr(C, "ERRAND_TRIP", 1.0)
    world = World(load_millbrook_scenario())
    asyncio.run(world.seed())
    dana = world.orch.get_agent_state("dana-whitcomb")
    plan = [_spec(n, "15:30", ["converse"], day=n + 1) for n in range(10)]
    errand = None
    for spec in plan[6:]:
        here, moves = world.settle(spec, plan)
        errand = next(t for t in dana.threads if t.ref == "goal:round_3")
        assert errand.other == "gordon-tibbs"
        if errand.status == "done":
            break
        if spec is plan[6]:
            assert dana in here["millbrook-village"]
            assert "dana-whitcomb" in {m.agent_id for m in moves if m.town == "millbrook-village"}
        for town, people in here.items():
            asyncio.run(
                world.manager.run_town_round(
                    town, world.states[town], spec, 10, present=people, plan=plan
                )
            )
    assert errand.status == "done"
    talk = next(c for c in dana.conversations if c.agents[:2] == ["dana-whitcomb", "gordon-tibbs"])
    assert talk.why == "errand" and talk.town == "millbrook-village"
    assert talk.turns[0]["move"] == "seek_out"


def test_old_friends_take_turns_visiting(world):
    """Half of the package's pairs meet on each visiting evening, and the one
    who stayed home last time does the travelling."""
    evenings = [
        _spec(n, "18:30", ["converse"], day=n + 1, weekday=day, beat="evening")
        for n, day in enumerate(["wednesday", "saturday", "wednesday", "saturday"])
    ]
    guests: dict[str, list[str]] = {}
    for spec in evenings:
        world.settle(spec, evenings)
        for states in world.states.values():
            for agent in states:
                for t in agent.threads:
                    if t.ref.startswith("pair:") and t.opened_round == spec.round:
                        guests.setdefault(t.ref, []).append(agent.agent_id)
                        host = world.orch.get_agent_state(t.other)
                        assert agent.current_town == host.current_town != agent.definition.town
    assert guests
    pairs = len(world.scenario.config.cross_town_pairs)
    assert len(guests) >= pairs - 1
    assert any(len(set(who)) == 2 for who in guests.values() if len(who) == 2)


# ── What visitors do there ─────────────────────────────────────────────────


def test_a_visitor_talks_there_and_takes_something_home(world):
    home, host = "dover", "parsippany"
    visitor = _voice(world, home)

    async def run():
        await world.seed()
        for n in range(1, 4):
            await world.visit(visitor, host, _spec(n, "12:30", ["converse"], day=n))

    asyncio.run(run())
    log = world.bus.get_event_log()
    hosted = [e for e in log if e.type == "agent_moved" and e.agent_id == visitor.agent_id]
    assert all(e.home_town == home for e in hosted if e.town == host)
    talks = [
        e.conversation
        for e in log
        if e.type == "conversation_started" and visitor.agent_id in e.conversation.participants
    ]
    assert talks and all(c.town == host for c in talks)
    crossed = [e for e in log if e.type == "cross_town_gossip"]
    assert any(e.from_agent == visitor.agent_id and e.to_town == host for e in crossed)
    assert any(e.to_agent == visitor.agent_id and e.to_town == home for e in crossed)
    argument_id, ref, heard_in = visitor.pending_topics[0]
    assert argument_id in world.manager.ctx.library.all
    assert ref in {f"conv:{c.id}" for c in talks} and heard_in == host


def test_a_visitor_hears_the_host_towns_own_news(world):
    local = next(
        n for n in world.scenario.config.news if n.towns and len(n.towns) < len(world.states)
    )
    host = local.towns[0]
    home = next(t for t in world.states if t not in local.towns)
    visitor = _voice(world, home)

    async def run():
        await world.seed()
        await world.visit(visitor, host, _spec(1, "12:30", ["news"], news_ids=[local.id], day=1))

    asyncio.run(run())
    log = world.bus.get_event_log()
    heard = [
        e for e in log if e.type == "news_reaction" and e.reaction.agent_id == visitor.agent_id
    ]
    assert heard and all(e.reaction.town == host for e in heard)
    assert [e for e in log if e.type == "news_injected" and e.news_id == local.id]


def test_summaries_count_residents_not_visitors(world):
    host = "parsippany"

    async def run():
        await world.seed()
        await world.visit(_voice(world, "dover"), host, _spec(1, "12:30", ["converse"], day=1))

    asyncio.run(run())
    ended = [
        e
        for e in world.bus.get_event_log()
        if e.type == "round_ended" and e.town == host and e.round == 1
    ]
    wire = ended[-1].summary[0]
    assert wire["town"] == host
    assert sum(wire["opinions"].values()) == len(world.states[host])


def test_a_visitors_prompt_says_where_they_are(world):
    visitor = _voice(world, "dover")
    visitor.current_town = "parsippany"
    prompt = world.manager.ctx.system_prompt(visitor)
    assert "Today you are in" in prompt and "Parsippany" in prompt
    visitor.current_town = None
    assert "Today you are in" not in world.manager.ctx.system_prompt(visitor)
