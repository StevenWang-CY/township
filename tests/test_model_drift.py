"""A model that leans one way may not take the cast with it: it can only say
where a resident's own reasons have brought them."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario
from social_stage import Stage

from backend.simulation import constants as C

sys.path.insert(0, str(Path(REPO_ROOT) / "scripts"))
import social_report  # noqa: E402


@pytest.mark.parametrize("option", ["greenway", "roads", "bonds"])
def test_a_leaning_model_cannot_drag_the_voices_along(option):
    """NJ-11, a longer run with three times the voices, is held to the same
    bound by ``scripts/social_report.py --neutral``."""
    assert social_report.drag("millbrook-budget", option, seeds=3) <= social_report.MOST_DRAG


def test_a_model_is_only_offered_what_the_ledger_has_brought_close():
    stage = Stage(load_millbrook_scenario(), "harlow-crossing")
    dana, model = stage["dana-whitcomb"], stage.ctx.model
    stage.settle_on(dana, "roads", lead=C.REACHABLE_GAP + 0.1)
    assert model.reachable_stances(dana.beliefs, "roads") == ["roads"]
    # Closer, they might doubt it. That is all they might do.
    stage.settle_on(dana, "roads", lead=C.REACHABLE_GAP - 0.1)
    assert model.reachable_stances(dana.beliefs, "roads") == ["roads", "undecided"]
    # Bonds is ahead with Dana now, but on two people's word, and since today.
    dana.beliefs.utilities["bonds"] = dana.beliefs.utilities["roads"] + 0.05
    dana.beliefs.sources = {"bonds": ["gordon-tibbs", "joe-colombo"]}
    dana.beliefs.leaning = "roads"
    assert model.reachable_stances(dana.beliefs, "roads") == ["roads", "undecided"]
    dana.beliefs.sources["bonds"].append("walt-hagen")
    assert model.reachable_stances(dana.beliefs, "roads") == ["roads", "undecided"]
    dana.beliefs.leaning = "bonds"
    assert model.reachable_stances(dana.beliefs, "roads") == ["roads", "bonds", "undecided"]


def test_a_stance_that_was_not_offered_is_not_taken_down():
    stage = Stage(load_millbrook_scenario(), "harlow-crossing")
    opinion = stage["dana-whitcomb"].current_opinion.model_copy()
    stage.ctx.take_down(opinion, {"candidate": "bonds", "confidence": 99}, ["roads", "undecided"])
    assert opinion.candidate == "roads" and opinion.confidence == 99


def test_a_starting_point_can_be_hedged_but_not_traded():
    """At the seed a voice may say it has not decided; it may not pick a side
    its author did not give it."""

    class Contrary(social_report.Counting):
        offered: list[list[str]] = []

        async def call_agent(self, system_prompt, messages, tools=None, *args, **kwargs):
            enum = tools[0]["input_schema"]["properties"]["candidate"]["enum"]
            self.offered.append(enum)
            return await super().call_agent(system_prompt, messages, tools, *args, **kwargs)

    Contrary.offered = []
    town = social_report.run("millbrook-budget", preset="quick", rounds=1, provider=Contrary)
    voices = [a for a in social_report.residents(town) if a.definition.tier == "voice"]
    assert len(Contrary.offered) == len(voices)
    leans = sorted(d.definition.initial_lean for d in voices)
    assert (
        sorted(next((s for s in o if s != "undecided"), "undecided") for o in Contrary.offered)
        == leans
    )
    assert all(o[-1] == "undecided" and len(o) <= 2 for o in Contrary.offered)
