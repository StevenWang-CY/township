"""Who is asked, who votes and who is counted: neighbors never reach a model,
residents who cannot vote are named beside the numbers and never in them."""

from __future__ import annotations

import asyncio
import sys
from collections import Counter
from pathlib import Path

import pytest
from conftest import REPO_ROOT

from backend.core.event_bus import EventBus
from backend.core.scenario import load_scenario
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.run_record import day_rollup

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402


@pytest.fixture(scope="module")
def last_days():
    """The two days around the vote in every NJ-11 town."""
    return social_report.run("nj11-2026", days=3)


def _of(town, kind):
    return [e for e in town._last_run_events if e.type == kind]


def test_no_ballot_is_ever_cast_for_someone_who_cannot_vote(last_days):
    people = {a.agent_id: a for a in social_report.residents(last_days)}
    outside = {i for i, a in people.items() if not a.definition.can_vote}
    assert len(outside) == 3
    cast = [e.agent_id for e in _of(last_days, "ballot_cast")]
    assert not outside & set(cast)
    assert len(cast) == len(set(cast)) == len(people) - len(outside)
    assert all(people[i].ballot is None for i in outside)


def test_the_record_says_what_they_would_have_chosen_and_keeps_it_out_of_the_count(last_days):
    people = {a.agent_id: a for a in social_report.residents(last_days)}
    outside = {i for i, a in people.items() if not a.definition.can_vote}
    told = {}
    for event in _of(last_days, "round_ended"):
        assert not set(event.would_have_chosen) & set(event.decided_agent_ids)
        assert not set(event.would_have_chosen) & set(told), "asked twice"
        told.update(event.would_have_chosen)
    assert told == {i: people[i].would_have_chosen for i in outside}

    district = _of(last_days, "election_result")[-1].district
    named = {row["agent_id"]: row["would_have_chosen"] for row in district["cannot_vote"]}
    assert named == told
    assert district["eligible"] == len(people) - len(outside)
    voted = [a.ballot.option for a in people.values() if a.ballot and a.ballot.option]
    assert sum(district["tally"].values()) == len(voted)
    assert Counter(voted) == {o: n for o, n in district["tally"].items() if n}


def test_they_say_something_that_day_once(last_days):
    said = [e for e in _of(last_days, "agent_speech") if e.move == "outside"]
    people = {a.agent_id: a for a in social_report.residents(last_days)}
    assert sorted(e.agent_id for e in said) == sorted(
        i for i, a in people.items() if not a.definition.can_vote
    )
    assert all(e.conversation_id is None for e in said)


def test_nobody_changes_their_mind_in_public_after_voting(last_days):
    voted: dict[str, int] = {}
    for event in last_days._last_run_events:
        if event.type == "ballot_cast":
            voted[event.agent_id] = event.round
        elif event.type == "opinion_changed":
            assert event.agent_id not in voted


def test_neighbors_never_reach_the_model_not_even_in_gods_view():
    scenario = load_scenario(Path(REPO_ROOT) / "scenarios" / "millbrook-budget")
    provider = social_report.Counting(scenario)
    town = SimulationOrchestrator(provider, EventBus(), scenario)
    asyncio.run(town._inject_god_view("The bridge has been closed to all traffic."))
    voices = [a for a in social_report.residents(town) if a.definition.tier == "voice"]
    assert provider.asked["neighbor"] == 0
    assert provider.asked["news"] == len(voices)
    reactions = [e for e in town.event_bus.get_event_log() if e.type == "god_view_injection"]
    assert len(reactions) == 1


def test_a_day_in_review_names_those_who_heard_the_other_side_and_stayed():
    town = social_report.run("millbrook-budget", days=4)
    events = town._serialized_events()
    spec = [s for s in town.plan if s.day == town.plan[0].day][-1]
    until = next(
        (
            n
            for n, e in enumerate(events)
            if e["type"] == "round_started" and e["round"] > spec.round
        ),
        len(events),
    )
    rollup = day_rollup(town.scenario, spec, town.agent_states, events[:until])
    stood = [e for e in events[:until] if e["type"] == "opinion_changed" and e.get("held_against")]
    assert rollup["stood_firm"] and len(rollup["stood_firm"]) <= 3
    for row in rollup["stood_firm"]:
        match = next(e for e in stood if e["agent_id"] == row["agent_id"])
        assert row["stance"] == match["new_opinion"]["candidate"]
        assert row["against"]["argument_id"]
