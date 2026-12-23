"""What a viewer reads: every change of mind has a cause, the cause points the
way of the change, and it happened in front of them."""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest
from conftest import REPO_ROOT

from backend.community import remarks
from backend.community.typeset import typeset
from backend.simulation.accounts import heard

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402

REAL_CAUSES = {"conversation", "news", "event", "persona", "god_view"}


@pytest.fixture(scope="module", params=["millbrook-budget", "nj11-2026"])
def town(request):
    return social_report.run(request.param)


@pytest.fixture(scope="module")
def library(town):
    return social_report.ArgumentLibrary(town.scenario, social_report.InfluenceModel(town.scenario))


@pytest.fixture(scope="module")
def said_again(town):
    """Every time somebody said where they stand, after the first."""
    return [e for e in town._last_run_events if e.type == "opinion_changed" and e.old_opinion]


@pytest.fixture(scope="module")
def changes(said_again):
    return [e for e in said_again if e.old_opinion.candidate != e.new_opinion.candidate]


@pytest.fixture(scope="module")
def restated(said_again):
    """The same answer as last time, from people who are surer of it now or less
    sure, by enough to notice."""
    return [
        e
        for e in said_again
        if e.old_opinion.candidate == e.new_opinion.candidate and abs(e.delta_confidence) >= 3
    ]


def test_every_change_of_mind_has_a_cause(changes):
    assert len(changes) >= 5
    for e in changes:
        assert e.influences, f"{e.agent_name}, round {e.round}"
        assert all(i.kind in REAL_CAUSES for i in e.influences)
        assert e.reason


def test_the_first_cause_points_the_way_of_the_change(town, library, changes):
    """Whoever is cited first really did argue for where they ended up."""
    undecided = town.scenario.undecided_id
    for e in changes:
        first = e.influences[0]
        assert first.direction == "toward", f"{e.agent_name}, round {e.round}"
        if first.argument_id is None or first.how == "answered":
            continue
        argument, new = library[first.argument_id], e.new_opinion.candidate
        if new == undecided:
            assert not library.favours(argument, e.old_opinion.candidate)
        else:
            assert library.favours(argument, new) or not library.favours(
                argument, e.old_opinion.candidate
            )


def test_the_reason_goes_the_way_the_number_went(town, restated):
    """Nobody who is surer than last time says what shook them, and nobody who
    is less sure says what helped."""
    quoted = set()
    for e in restated:
        way = "toward" if e.delta_confidence > 0 else "away"
        shown = f"{e.agent_name}, round {e.round}, {e.delta_confidence:+d}: {e.reason}"
        ways = [cause.direction for cause in e.influences]
        assert way not in ways or ways[0] == way, shown
        for cause in e.influences:
            said = heard(town.get_agent_state(e.agent_id), cause) if cause.argument_id else ""
            if said and typeset(said) in e.reason:
                quoted.add(way)
                assert cause.direction == way, shown
    assert quoted == {"toward", "away"}


def _could_be(situation: str, reason: str) -> bool:
    """Whether the phrase book has this for somebody in that situation."""
    lines = [line for lines in remarks.REASONS[situation].values() for line in lines]
    return any(
        all(typeset(part) in reason for part in re.split(r"\{\w+\}", line)) for line in lines
    )


def test_a_neighbor_who_has_not_moved_says_which_way_the_number_went(town, restated):
    undecided, told = town.scenario.undecided_id, set()
    for e in restated:
        if town.get_agent_state(e.agent_id).definition.tier == "voice":
            continue
        up = e.delta_confidence > 0
        if e.new_opinion.candidate == undecided:
            situation = "closer" if up else "unsure"
        else:
            situation = "firmer" if up else "shaken"
        told.add(situation)
        assert _could_be(situation, e.reason), f"{situation}, {e.agent_name}: {e.reason}"
    assert {"firmer", "closer"} <= told


def test_whoever_has_come_round_argues_for_where_they_are(town, library, changes):
    """What a voice adds in its own words is not what it used to say."""
    for e in changes:
        now = e.new_opinion.candidate
        if now == town.scenario.undecided_id:
            continue
        says = town.get_agent_state(e.agent_id).definition.says.arguments
        for argument_id, lines in says.items():
            if any(typeset(line) in e.new_opinion.reasoning for line in lines):
                assert library.favours(library[argument_id], now), f"{e.agent_name}: {argument_id}"


def test_every_cited_conversation_was_staged_with_that_resident_in_it(town, changes):
    staged = {
        e.conversation.id: set(e.conversation.participants)
        for e in town._last_run_events
        if e.type == "conversation_started"
    }
    seen = 0
    for e in changes:
        for i in e.influences:
            if i.kind != "conversation":
                continue
            seen += 1
            talk = staged[i.ref.removeprefix("conv:")]
            assert e.agent_id in talk
            assert i.agent_id in talk and i.agent_id != e.agent_id
    assert seen


def test_everything_in_a_ledger_can_be_pointed_at(town):
    """No conversation push without a talk that was published."""
    staged = {e.conversation.id for e in town._last_run_events if e.type == "conversation_started"}
    for agent in social_report.residents(town):
        for entry in agent.beliefs.ledger:
            if entry.kind == "conversation":
                assert entry.ref.removeprefix("conv:") in staged


def test_nobody_talks_to_someone_in_another_town(town):
    """Everyone in a conversation has been brought to the town it is in."""
    where = {a["id"]: a["town"] for a in town._last_run_events[0].agents}
    across = 0
    for e in town._last_run_events:
        if e.type == "agent_moved":
            where[e.agent_id] = e.town
        elif e.type == "conversation_started":
            talk = e.conversation
            assert {where[i] for i in talk.participants} == {talk.town}, talk.participant_names
            home = {town.get_agent_state(i).definition.town for i in talk.participants}
            across += len(home) > 1
    assert across, "old friends in the next town never met"
