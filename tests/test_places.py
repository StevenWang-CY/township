"""Saying where something happened, as a neighbor would."""

from __future__ import annotations

import inspect
import random
import sys
from pathlib import Path

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario, load_nj11_scenario
from social_stage import Stage

from backend.community.typeset import typeset
from backend.core import places
from backend.core.places import place_phrase
from backend.simulation import captions, prompts, recap, tally
from backend.simulation.encounters import Encounter
from backend.simulation.exchange import Turn
from backend.simulation.run_record import serialize

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402

PACKAGES = {"nj11-2026": load_nj11_scenario, "millbrook-budget": load_millbrook_scenario}


@pytest.mark.parametrize(
    ("place", "said"),
    [
        # The examples of placePhrase (frontend/src/lib/story/narrate.test.ts).
        ("Public Library", "at the library"),
        ("Town Park", "in Town Park"),
        ("Blackwell Street", "on Blackwell Street"),
        ("Main Street Bridge", "on the Main Street Bridge"),
        ("Lake Parsippany", "by Lake Parsippany"),
        ("Hindu Temple", "at the Hindu temple"),
        ("Church", "at church"),
        ("La Finca Restaurant", "at La Finca Restaurant"),
        ("Route 9", "on Route 9"),
        # Only a kind of place, whatever describes it.
        ("Factory", "at the factory"),
        ("Town Hall", "at the town hall"),
        ("Corporate Park", "at the corporate park"),
        ("Public Housing", "by the public housing"),
        ("Commercial Strip", "on the commercial strip"),
        ("Residential Area", "in the residential area"),
        ("Residential Cul-de-sacs", "in the residential cul-de-sacs"),
        ("Community Garden", "in the community garden"),
        # A name of its own.
        ("Stillwater River", "by the Stillwater River"),
        ("The Wheelhouse Diner", "at the Wheelhouse Diner"),
        ("The Green", "at the Green"),
        ("Harlow Firehouse", "at the Harlow Firehouse"),
        ("Harlow Plaza", "at Harlow Plaza"),
        ("Rosa's Market", "at Rosa's Market"),
        ("St. Mary's Church", "at St. Mary's Church"),
        ("NJ Transit Stop", "at the NJ Transit Stop"),
        # Nobody has gone anywhere yet.
        ("", "around town"),
    ],
)
def test_a_place_is_said_the_way_people_say_it(place, said):
    assert place_phrase(place) == said


@pytest.fixture(scope="module", params=PACKAGES)
def scenario(request):
    return PACKAGES[request.param]()


def _landmarks(scenario) -> list[str]:
    return [lm["name"] for town in scenario.towns.values() for lm in town["landmarks"]]


def test_the_rules_know_no_place_by_name(scenario):
    source = inspect.getsource(places)
    named = [name for name in _landmarks(scenario) if name in place_phrase(name)]
    assert named
    for name in [*named, *(town["name"] for town in scenario.towns.values())]:
        assert name not in source, name


def test_a_caption_says_where_people_met(scenario):
    one, two = Stage(scenario, scenario.town_ids[0]).people[:2]
    for name in _landmarks(scenario):
        for seed in range(4):
            meeting = Encounter([one, two], name)
            line = captions.why(meeting, 1, "", "", random.Random(seed))
            assert line.endswith(f" {place_phrase(name)}."), line


def test_what_people_remember_and_are_told_says_where(scenario):
    stage = Stage(scenario, scenario.town_ids[0])
    one, two = stage.people[:2]
    for name in (lm["name"] for lm in scenario.towns[stage.town]["landmarks"]):
        for person in (one, two):
            person.current_location = name
        stage.play(one, two)
        assert f", {place_phrase(name)}, with " in one.memory_records[-1].text
        message = prompts.turn_message(
            Turn(one.agent_id, "small_talk", two.agent_id),
            one,
            [one, two],
            moment="Tuesday",
            to_go="The vote is tomorrow.",
            place=name,
            why="",
            so_far=[],
            names=stage.ctx.names,
            other="",
            away="",
            goal="",
        )
        here = f"Tuesday. The vote is tomorrow. You are {place_phrase(name)}."
        assert message.startswith(here)


@pytest.fixture(scope="module")
def campaign(scenario):
    return social_report.run(scenario.id)


def test_the_notable_talks_say_who_and_where(campaign):
    """Visitors included: a talk is remembered by people's names, never by ids."""
    names = campaign_names(campaign)
    where = {typeset(place_phrase(name)) for name in _landmarks(campaign.scenario)}
    for town, people in campaign.agent_states.items():
        lines = tally.notable_conversations(people, names, limit=40)
        assert lines, town
        assert campaign.district_summary.by_town[town].notable_conversations == lines[:3]
        for line in lines:
            who = next(line.partition(f" {place}: ")[0] for place in where if f" {place}: " in line)
            assert all(name[:1].isupper() and "-" not in name for name in who.split(" & ")), line


def campaign_names(campaign) -> dict[str, str]:
    return {a.agent_id: a.definition.name for a in social_report.residents(campaign)}


def test_the_account_of_a_run_says_where(campaign):
    record = recap._Record(
        campaign.scenario, campaign.district_summary, serialize(campaign._last_run_events)
    )
    journeys = [row for row in recap._journeys(record) if row["said"]]
    assert journeys
    for row in journeys:
        talk = row["said"][1]
        assert f" {place_phrase(talk['location'])} on " in recap._journey(record, row)
    quarrel = recap._made_up(record)
    assert quarrel is None or any(
        f" had words {place_phrase(name)} on " in quarrel for name in _landmarks(campaign.scenario)
    )
