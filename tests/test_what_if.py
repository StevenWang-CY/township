"""The events a What if page offers: what the engine takes each to be about, what
one does to a town before and after it has voted, and what none of them may do,
which is make something up about a real person."""

from __future__ import annotations

import asyncio
import re
from collections import defaultdict

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario
from fastapi.testclient import TestClient
from social_stage import Stage

from backend.community.remarks import ASKED_ABOUT_NEWS
from backend.community.typeset import typeset
from backend.core.event_bus import EventBus
from backend.providers.mock import MockProvider
from backend.simulation.gods_view import GodsView
from backend.simulation.influence import InfluenceModel
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.prompts import news_message
from backend.tools.schemas import build_tools

#: None is an event that has nothing to do with the vote.
ABOUT = {
    "ice-dover": "immigration",
    "healthcare-increase": "healthcare",
    "parsippany-layoffs": "jobs",
    "gateway-stops": "transit",
    "school-cuts": "education",
    "rent-control": "cost-of-living",
    "one-vote-house": "national",
    "community-award": None,
}


def test_every_imagined_event_is_about_what_it_says():
    """The engine files an event by the words in it. "Immigrant" once filed a
    restaurant's prize under raids."""
    scenario = load_nj11_scenario()
    model = InfluenceModel(scenario)
    assert {p["id"]: model.match_issue(p["description"]) for p in scenario.god_scenarios} == ABOUT


def test_a_prize_for_the_restaurant_moves_nobody_and_is_not_answered_with_a_raid():
    scenario = load_nj11_scenario()
    prize = next(p for p in scenario.god_scenarios if p["id"] == "community-award")
    dover = Stage(scenario, "dover")
    reactions = asyncio.run(GodsView(dover.ctx).inject(prize["description"], dover.people))
    assert {r.impact_on_vote for r in reactions} == {"no_effect"}
    said = next(r.reasoning for r in reactions if r.agent_id == "carlos-restrepo")
    says = dover["carlos-restrepo"].definition.says
    assert said not in {typeset(x) for lines in says.arguments.values() for x in lines}
    assert said in {typeset(x) for x in says.moves["asked"]}


def test_whoever_has_not_decided_does_not_say_they_have():
    """Not "I'd already made up my mind", next to a line that says they had not."""
    scenario = load_nj11_scenario()
    decided = {
        *(x for how in ("strengthens_current", "weakens_current") for x in ASKED_ABOUT_NEWS[how]),
        "I had it all worked out until I heard that.",
    }
    torn = spoke = 0
    for preset in scenario.god_scenarios:
        dover = Stage(scenario, "dover")
        for r in asyncio.run(GodsView(dover.ctx).inject(preset["description"], dover.people)):
            if dover[r.agent_id].opinions[0].candidate != scenario.undecided_id:
                continue
            torn += 1
            spoke += r.impact_on_vote != "no_effect"
            assert not any(r.reasoning.startswith(x) for x in decided), r.reasoning
    assert torn > 20 and spoke > 10


def test_nobody_answers_two_questions_running_with_the_same_words():
    """Three lines for news they have no words for, and three such questions."""
    scenario = load_nj11_scenario()
    dover = Stage(scenario, "dover")
    carlos = dover["carlos-restrepo"]
    said = [
        asyncio.run(GodsView(dover.ctx).react(carlos, what, number=n)).reasoning
        for n, what in enumerate(("The bakery moves.", "It snows.", "A film is shot here."), 1)
    ]
    assert len(set(said)) == 3


def test_a_pension_that_recovers_does_not_help_the_people_who_would_pay_it_down():
    """What an event is about does not say whom it helps, so its author does."""
    town = _district(load_millbrook_scenario())
    presets = {p["id"]: p["description"] for p in town.scenario.god_scenarios}
    model, view = (
        InfluenceModel(town.scenario),
        GodsView(Stage(town.scenario, "harlow-crossing").ctx),
    )
    pushes = {
        name: {o: d for _, o, d in model._news_effects(view._as_news(presets[name], 1))}
        for name in presets
    }
    assert "bonds" not in pushes["pension-rebound"]
    assert pushes["bridge-closure"]["roads"] > 0 > pushes["bridge-closure"]["greenway"]
    # Changed by a visitor, it is theirs, and is filed by its words.
    assert not view._as_news(presets["bridge-closure"] + " For a day.", 1).effects


def test_no_imagined_event_takes_a_side_the_package_does_not():
    """Both are for the tunnel, and either could be the one vote."""
    scenario = load_nj11_scenario()
    model, view = InfluenceModel(scenario), GodsView(Stage(scenario, "dover").ctx)
    for name in ("gateway-stops", "one-vote-house"):
        text = next(p["description"] for p in scenario.god_scenarios if p["id"] == name)
        pushes = {o: d for _, o, d in model._news_effects(view._as_news(text, 1))}
        assert pushes["mejia"] == pushes["hathaway"], name


def test_they_speak_to_what_they_were_asked():
    """Aid to Israel and a vacancy in the House are both national politics."""
    scenario = load_nj11_scenario()
    house = next(p for p in scenario.god_scenarios if p["id"] == "one-vote-house")
    for town in scenario.town_ids:
        stage = Stage(scenario, town)
        for r in asyncio.run(GodsView(stage.ctx).inject(house["description"], stage.people)):
            assert not re.search(r"conditions|Israel|Netanyahu", r.reasoning), r.reasoning


def test_no_imagined_event_is_the_doing_of_a_real_person():
    """An event may be made up. What somebody on the ballot said or did may not."""
    scenario = load_nj11_scenario()
    real = {o.label for o in scenario.config.options} | {"Trump"}
    for preset in scenario.god_scenarios:
        shown = f"{preset['name']} {preset['description']}"
        named = [name for name in real if re.search(rf"\b{name}\b", shown)]
        assert not named, f"{preset['id']} puts words or deeds on {named}"


def test_a_reaction_to_news_is_asked_for_in_one_way():
    """The message and the tool it names go to a model together."""
    scenario = load_nj11_scenario()
    message = news_message(scenario, "A headline", "And the line under it.", "Tuesday, midday")
    tool = build_tools(scenario)["ReactToNews"]["input_schema"]["properties"]["reasoning"]
    for words in ("entence or two", "do not read it to them", "add no facts of your own"):
        assert words in message and words in tool["description"], words


# ── What it does to a town ─────────────────────────────────────────────────


@pytest.fixture(autouse=True)
def _own_folders(monkeypatch, tmp_path):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))


def _district(scenario) -> SimulationOrchestrator:
    return SimulationOrchestrator(MockProvider(), EventBus(), scenario)


def _everyone(town) -> list:
    return [a for people in town.agent_states.values() for a in people]


def test_minds_can_be_changed_when_everybody_has_voted_and_no_ballot_is():
    """The page tells people to ask once the campaign is over."""
    town = _district(load_nj11_scenario())
    asyncio.run(town.run_full_simulation())
    ballots = {a.agent_id: a.ballot and a.ballot.model_copy() for a in _everyone(town)}
    assert all(ballots[a.agent_id] for a in _everyone(town) if a.definition.can_vote)
    changed = []
    for preset in town.scenario.god_scenarios:
        before = {a.agent_id: a.current_opinion.candidate for a in _everyone(town)}
        asyncio.run(town.inject_god_view(preset["description"]))
        changed += [a for a in _everyone(town) if a.current_opinion.candidate != before[a.agent_id]]
    assert changed and any(a.ballot for a in changed)
    assert {a.agent_id: a.ballot for a in _everyone(town)} == ballots


def test_a_town_that_has_not_run_yet_says_where_it_starts_before_it_answers(monkeypatch):
    from backend.main import app

    town = _district(load_millbrook_scenario())
    for name, value in (
        ("orchestrator", town),
        ("event_bus", town.event_bus),
        ("scenario", town.scenario),
        ("anthropic_client", town.client),
    ):
        monkeypatch.setattr(app.state, name, value)
    closed = next(p for p in town.scenario.god_scenarios if p["id"] == "bridge-closure")
    with TestClient(app) as client:
        first = client.post("/api/gods-view", json={"description": closed["description"]}).json()
        second = client.post("/api/gods-view", json={"description": closed["description"]}).json()
    # They have views, so the news finds something to push against.
    assert sum(first["impact_summary"].values()) - first["impact_summary"]["no_effect"] > 10
    # Where somebody starts from is not something the news has done to them.
    leans = defaultdict(int)
    for agent in _everyone(town):
        leans[agent.definition.initial_lean] += 1
    assert first["opinion_distribution_before"] == leans
    assert len(first["opinion_shifts"]) < len(_everyone(town)) / 4
    assert second["opinion_distribution_before"] == first["opinion_distribution_after"]
    # Everybody says where they start once, and before they are told anything.
    log = town.event_bus.get_event_log()
    told = next(n for n, e in enumerate(log) if e.type == "god_view_injection")
    seeds = [
        n for n, e in enumerate(log) if e.type == "opinion_changed" and e.trigger.kind == "seed"
    ]
    assert len(seeds) == len(_everyone(town)) and max(seeds) < told


def test_a_page_opened_before_the_first_run_hears_what_was_asked(monkeypatch):
    """Whoever reloads it is told the question again, what everybody said, and
    where they stood: without that it called the whole town undecided."""
    from backend.main import app

    town = _district(load_millbrook_scenario())
    for name in ("orchestrator", "event_bus", "scenario", "anthropic_client"):
        value = {"orchestrator": town, "anthropic_client": town.client}.get(name)
        monkeypatch.setattr(app.state, name, value or getattr(town, name))
    monkeypatch.setattr("backend.main.event_bus", town.event_bus)
    closed = next(p for p in town.scenario.god_scenarios if p["id"] == "bridge-closure")
    with TestClient(app) as client:
        client.post("/api/gods-view", json={"description": closed["description"]})
        with client.websocket_connect("/ws") as page:
            page.send_text("ping")  # answered after everything there is to tell
            heard = list(iter(page.receive_json, {"type": "pong"}))
    stood = {e["agent_id"]: e["new_opinion"]["candidate"] for e in heard[: len(_everyone(town))]}
    assert stood == {a.agent_id: a.definition.initial_lean for a in _everyone(town)}
    assert [e["type"] for e in heard if e["type"].startswith("god")] == [
        "god_view_injection",
        "gods_view_result",
    ]


def test_a_what_if_happens_where_the_run_has_got_to():
    """Not an hour after each resident's own last read-out."""
    town = _district(load_nj11_scenario())
    plan = town.scenario.plan_for("campaign", days=9)
    # An hour in which nobody is asked where they stand, some days in.
    hour = next(s.round for s in plan if s.round > 5 and not {"opinion", "reflect"} & set(s.phases))
    asyncio.run(town.run_full_simulation(hour + 1, preset="campaign", days=9))
    presets = {p["id"]: p["description"] for p in town.scenario.god_scenarios}
    for name in ("ice-dover", "healthcare-increase", "ice-dover"):
        asyncio.run(town.inject_god_view(presets[name]))
    said = [
        e
        for e in town.event_bus.get_event_log()
        if e.type == "opinion_changed" and e.trigger.kind == "god_view"
    ]
    assert {e.round for e in said} == {e.new_opinion.round_number for e in said} == {hour}
    # Each has a name of its own, even one that is asked twice.
    assert {i.ref for e in said for i in e.influences} == {"god:1", "god:2", "god:3"}
    pushes = defaultdict(set)
    for agent in _everyone(town):
        for entry in agent.beliefs.ledger:
            if entry.ref.startswith("god:"):
                assert entry.round == hour
                pushes[entry.ref].add(entry.note[:40])
    assert pushes and all(len(notes) == 1 for notes in pushes.values())
