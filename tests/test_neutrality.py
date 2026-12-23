"""Is the engine even-handed? Give one option everything another one owns, and
the outcome has to go with it.

These run on the fictional package, where a campaign takes a second or two.
``scripts/social_report.py --neutral`` runs the statistical versions on both."""

from __future__ import annotations

import asyncio
import copy
import sys
from collections import Counter
from pathlib import Path

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario, load_nj11_scenario
from social_stage import Stage

from backend.core.scenario import ScenarioOption
from backend.simulation import constants as C
from backend.simulation.gods_view import GodsView
from backend.simulation.influence import InfluenceModel
from backend.simulation.news import Headline
from backend.simulation.prompts import what_they_say
from backend.simulation.round_manager import RoundManager

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402

PACKAGE = "millbrook-budget"
TRADES = [("greenway", "roads"), ("roads", "bonds"), ("greenway", "bonds")]


def _story(town, trade: dict[str, str]) -> list[tuple]:
    """Everything that happened, with options called by the other's name."""

    def option(name):
        return trade.get(name, name)

    def argument(argument_id):
        if not argument_id:
            return None
        owner, _, name = argument_id.partition(".")
        return f"{option(owner)}.{name}"

    out = []
    for e in town._last_run_events:
        if e.type == "conversation_started":
            c = e.conversation
            matter = argument(c.matter.argument_id) if c.matter else None
            out.append((c.round, c.town, tuple(c.participants), c.location, c.kind, matter))
        elif e.type == "agent_speech":
            out.append((e.agent_id, e.move, argument(e.argument_id)))
        elif e.type == "opinion_changed":
            out.append((e.agent_id, option(e.new_opinion.candidate), e.new_opinion.confidence))
        elif e.type == "ballot_cast":
            out.append((e.agent_id, option(e.option)))
    return out


@pytest.mark.parametrize(("a", "b"), TRADES)
def test_trading_everything_two_options_own_trades_the_outcome_exactly(monkeypatch, a, b):
    """Alignment, positions, arguments, supporters and headlines all change
    hands. With the seeding noise off, the two stories are word for word the
    same story about the other option: no label, no list order, no accident."""
    monkeypatch.setattr(C, "SEED_NOISE", 0.0)
    plain = social_report.run(PACKAGE)
    traded = social_report.run(PACKAGE, change=social_report.swap(a, b))
    assert _story(plain, {}) == _story(traded, {a: b, b: a})
    ends, other = social_report.standing(plain), social_report.standing(traded)
    assert (ends[a], ends[b]) == (other[b], other[a])


def _with_a_pool(scenario) -> None:
    """A fourth option that has everything the third has, half of its people
    too, and stands for something else in so many words."""
    pool = copy.deepcopy(scenario.options_data["bonds"])
    pool["positions"] = [{"issue": "Swimming", "stance": "Dig the pool."}]
    for data in [*scenario.options_data.values(), pool]:
        for row in data["arguments"]:
            answers = row["answers"].items()
            row["answers"] |= {i.replace("bonds.", "pool."): lines for i, lines in answers}
    scenario.options_data["pool"] = pool
    option = ScenarioOption(id="pool", name="Pool", label="Pool", color="#3a7bd5")
    scenario.config.options.append(option)
    everyone = [d for people in scenario.agents.values() for d in people]
    for defn in [d for d in everyone if d.initial_lean == "bonds"][::2]:
        defn.initial_lean = "pool"


def test_the_order_options_are_listed_in_decides_nothing(monkeypatch):
    """With four of them, and two level on everything, there is a tie to settle
    most evenings, for second place and for last. It goes by who is asking and
    what the options stand for, so the file may list them any way it likes."""
    monkeypatch.setattr(C, "SEED_NOISE", 0.0)

    def listed(*order):
        def change(scenario):
            _with_a_pool(scenario)
            scenario.config.options.sort(key=lambda option: order.index(option.id))

        return _story(social_report.run(PACKAGE, days=10, change=change), {})

    first = listed("greenway", "roads", "bonds", "pool")
    assert listed("pool", "bonds", "roads", "greenway") == first
    assert listed("bonds", "greenway", "pool", "roads") == first


def test_what_a_neighbor_has_no_room_for_is_not_always_the_same_options():
    """A visitor's page gives them a few lines. Reasons they hold alike come in
    an order of their own, not in the order of the options."""
    stage = Stage(load_millbrook_scenario(), "harlow-crossing")
    label, first = stage.scenario.option_label, Counter()
    for agent in stage.people:
        if agent.definition.tier == "voice":
            continue
        stage.on_the_fence(agent)
        for held in agent.arguments.values():
            held.strength = 0.5
        line = what_they_say(agent, stage.scenario, 1)[0]
        first.update(o for o in stage.scenario.option_ids if f"({label[o]}: " in line)
    assert set(first) == set(stage.scenario.option_ids)


@pytest.mark.parametrize("load", [load_nj11_scenario, load_millbrook_scenario])
def test_an_imagined_event_helps_nobody_for_being_listed_first(load):
    """Nobody has written down whom it helps, so the engine works it out."""

    def helped(turned: bool) -> dict[str, list[tuple]]:
        scenario = load()
        if turned:
            scenario.config.options.reverse()
        model = InfluenceModel(scenario)
        shown = {p["id"]: Headline("god-1", "", p["description"]) for p in scenario.god_scenarios}
        return {name: model._news_effects(item) for name, item in shown.items()}

    assert helped(turned=False) == helped(turned=True)
    assert any(helped(turned=False).values())


def test_a_headline_on_two_subjects_is_not_filed_under_the_first_options():
    """A package may leave its issues to be read off what the options say."""

    def filed(turned: bool) -> tuple[str | None, list[tuple]]:
        scenario = load_millbrook_scenario()
        scenario.config.issues = []
        for option, issue in (("greenway", "Parks"), ("roads", "Roads"), ("bonds", "Debt")):
            stands_for = [{"issue": issue, "stance": "All of it."}]
            scenario.options_data[option] |= {"positions": stands_for, "alignment": {}}
        if turned:
            scenario.config.options.reverse()
        model, both = InfluenceModel(scenario), Headline("god-1", "Parks and roads", "")
        return model.match_issue(both.headline), model._news_effects(both)

    assert filed(turned=False) == filed(turned=True)


def test_a_cap_on_rents_moves_nobody():
    """Nothing in the package says who would gain by one, and on what things
    cost two of the three stand alike."""
    dover = Stage(load_nj11_scenario(), "dover")
    rents = next(p for p in dover.scenario.god_scenarios if p["id"] == "rent-control")
    before = {a.agent_id: dict(a.beliefs.utilities) for a in dover.people}
    reactions = asyncio.run(GodsView(dover.ctx).inject(rents["description"], dover.people))
    assert {r.impact_on_vote for r in reactions} == {"no_effect"}
    assert {a.agent_id: a.beliefs.utilities for a in dover.people} == before


def test_the_engine_does_not_run_up_the_score(monkeypatch):
    """With every headline off, whoever starts ahead may not run away with it."""
    _, _, gained = social_report.amplification(PACKAGE, seeds=4)
    assert gained <= social_report.MOST_AMPLIFICATION


def test_prompts_do_not_put_the_same_option_first_for_everybody():
    """Each voice meets the options in an order of its own, and every option
    leads equally often across the cast."""
    town = social_report.run(PACKAGE, days=1)
    ctx = RoundManager(town.client, town.event_bus, town.scenario).ctx
    voices = [a for a in social_report.residents(town) if a.definition.tier == "voice"]
    first = Counter(ctx.option_order(a)[0] for a in voices)
    assert set(first) == set(town.scenario.option_ids)
    assert max(first.values()) - min(first.values()) <= 1
    for agent in voices:
        order = ctx.option_order(agent)
        briefing = town.scenario.build_full_context(order)
        names = [town.scenario.options_data[o]["name"] for o in order]
        found = [briefing.index(f"### {name}") for name in names]
        assert found == sorted(found)
