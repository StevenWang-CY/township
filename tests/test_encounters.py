"""Who meets whom: people talk to whoever is standing there, for a reason."""

from __future__ import annotations

import random

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario
from social_stage import Stage

from backend.core.scenario import RoundSpec
from backend.core.types import Thread
from backend.simulation import constants as C
from backend.simulation import threads, ties, whereabouts
from backend.simulation.encounters import Town


@pytest.fixture()
def stage():
    return Stage(load_millbrook_scenario(), "harlow-crossing")


def _shape(meetings):
    return [([a.agent_id for a in m.members], m.place, m.kind, m.why) for m in meetings]


def test_the_same_town_meets_the_same_way_whatever_order_it_is_listed_in(stage):
    expected = _shape(stage.meetings(3))
    assert expected
    for n in range(3):
        shuffled = random.Random(n).sample(stage.people, len(stage.people))
        assert _shape(stage.meetings(3, shuffled)) == expected
    assert _shape(stage.meetings(4)) != expected


def test_nobody_is_in_two_talks_and_no_talk_is_a_crowd(stage):
    for round_num in range(1, 25):
        meetings = stage.meetings(round_num)
        everyone = [a.agent_id for m in meetings for a in m.members]
        assert len(everyone) == len(set(everyone))
        for m in meetings:
            assert 2 <= len(m.members) <= 4
            assert all(stage.by_id.get(a.agent_id) is a for a in m.members)
            # Whoever joined was already standing there; it is always somebody's own spot.
            assert m.place in {a.current_location for a in m.members[:2]}
            assert all(a.current_location == m.place for a in m.members[2:])


def _approached(stage, opener, last=40):
    """Whom someone turns to, over many separate beats."""
    out = []
    for round_num in range(1, last + 1):
        town = Town(
            stage.mind, stage.town, stage.scenario.towns[stage.town], round_num, stage.people
        )
        out.append(town._approach(opener))
    return out


def test_an_owed_answer_beats_whoever_is_standing_nearby(stage):
    nancy, frank = stage["nancy-allen"], stage["frank-bruno"]
    frank.current_location = "Harlow Firehouse"
    nancy.current_location = "Community Fields"
    nancy.contacts = {}
    for other in stage.people:
        ties.meet(nancy, other, 0, None, {}) if other is not nancy else None
        for known in nancy.contacts.values():
            known.last_round = -20
    before = sum(m.members[1] is frank for m in _approached(stage, nancy))
    nancy.threads.append(
        Thread(
            id="th:x",
            kind="unanswered",
            owner=nancy.agent_id,
            other=frank.agent_id,
            argument_id="roads.nothing-new",
            opened_round=0,
            due_round=99,
            status="answered",
            reply_id="roads.everyone-uses-them",
        )
    )
    meetings = _approached(stage, nancy)
    after = sum(m.members[1] is frank for m in meetings)
    assert before <= 4 and after >= 36
    assert all(m.kind == "return" and m.why == "answer" for m in meetings if m.members[1] is frank)


def test_a_quarrel_keeps_people_apart(stage):
    rocco, walt = stage["rocco-disanto"], stage["walt-hagen"]
    walt.current_location = rocco.current_location
    town = Town(stage.mind, stage.town, stage.scenario.towns[stage.town], 1, stage.people)
    before = sum(town.pulls(rocco, walt).values())
    ties.add_strain(rocco, walt, C.STRAIN_ADDED, 1)
    assert sum(town.pulls(rocco, walt).values()) == pytest.approx(
        before - C.W_STRAIN * C.STRAIN_ADDED
    )


def test_an_errand_finds_the_person_it_names():
    stage = Stage(load_millbrook_scenario(), "millbrook-village")
    adele = stage["adele-pruitt"]
    met = None
    for round_num in range(29):
        threads.errands_due(adele, round_num, 29, stage.ctx.directory, stage.mind)
        due = threads.live_errands(adele, round_num)
        if due:
            assert due[0].other == "gordon-tibbs" and due[0].argument_id == "bonds.levy-cut"
            met = next(
                (m for m in stage.meetings(round_num) if m.why == "errand" and adele in m.members),
                None,
            )
            if met:
                break
    assert met is not None, "Adele never went to find Gordon"
    assert [a.agent_id for a in met.members[:2]] == ["adele-pruitt", "gordon-tibbs"]


def test_goals_are_told_by_the_stage_of_the_run_not_by_the_round_number(stage):
    dana = stage["dana-whitcomb"]  # "round_3: give Gordon's pension case a fair hearing"
    opened = {}
    for total in (5, 29):
        dana.threads = []
        for round_num in range(total):
            threads.errands_due(dana, round_num, total, stage.ctx.directory, stage.mind)
            if dana.threads:
                opened[total] = round_num
                break
    assert opened == {5: 3, 29: 17}


# ── Where people are ───────────────────────────────────────────────────────


def _spec(clock="12:30", weekday=None, event=None, round_num=1):
    return RoundSpec(
        round=round_num, clock=clock, phases=["converse"], day=1, weekday=weekday, event=event
    )


def test_people_stand_where_their_routine_has_them():
    scenario = load_nj11_scenario()
    stage = Stage(scenario, "dover")
    carlos, tom = stage["carlos-restrepo"], stage["tom-kowalski"]
    # 14:30: both routines have them at Bodega Row for coffee.
    for agent in (carlos, tom):
        spot = whereabouts.spot_for(agent, "dover", scenario.towns, _spec("14:30"), scenario.id)
        assert spot["name"] == "Bodega Row"
    names = {lm["name"] for lm in scenario.towns["dover"]["landmarks"]}
    for clock in ("06:00", "08:00", "13:00", "19:00", "23:00"):
        for agent in stage.people:
            spot = whereabouts.spot_for(agent, "dover", scenario.towns, _spec(clock), scenario.id)
            assert spot is None or spot["name"] in names


def test_a_stop_that_names_its_day_only_happens_that_day():
    routine = [
        {"time": "07:30", "location": "Diner", "activity": "Tuesdays: coffee with Gordon"},
        {"time": "06:00", "location": "Porch", "activity": "Walks the loop"},
    ]
    assert whereabouts.stop_at(routine, (8, 0), "tuesday")["location"] == "Diner"
    assert whereabouts.stop_at(routine, (8, 0), "friday")["location"] == "Porch"
    # Without a calendar every day is any day.
    assert whereabouts.stop_at(routine, (8, 0), None)["location"] == "Diner"


def test_a_commute_waits_for_a_working_day():
    routine = [
        {"time": "06:00", "location": "Home", "activity": "Coffee"},
        {"time": "09:00", "location": "dover: Factory", "activity": "Work"},
    ]
    assert whereabouts.stop_at(routine, (12, 30), "monday")["location"] == "dover: Factory"
    assert whereabouts.stop_at(routine, (12, 30), "sunday")["location"] == "Home"


def test_an_event_gathers_a_good_part_of_the_town():
    scenario = load_millbrook_scenario()
    stage = Stage(scenario, "millbrook-village")
    event = {"kind": "town_hall", "host_town": "millbrook-village", "label": "Town hall"}
    spec = _spec("18:00", "wednesday", event, round_num=10)
    spots = [
        whereabouts.spot_for(a, "millbrook-village", scenario.towns, spec, scenario.id)
        for a in stage.people
    ]
    there = sum(bool(s) and s["name"] == "Millbrook Town Hall" for s in spots)
    assert len(stage.people) / 3 < there < len(stage.people)
