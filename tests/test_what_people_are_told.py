"""Whoever speaks for a resident has the facts in front of it, every time. What
is not there, a model makes up: it once had a candidate vote on a bill in a
Congress they had never sat in."""

from __future__ import annotations

import pytest
from conftest import load_millbrook_scenario, load_nj11_scenario
from social_stage import Stage

from backend.community.typeset import unwrapped
from backend.providers.mock import MockProvider
from backend.simulation.prompts import ONLY_WHAT_YOU_ARE_TOLD


@pytest.fixture(scope="module", params=[load_nj11_scenario, load_millbrook_scenario])
def scenario(request):
    return request.param()


def test_the_sheet_has_every_choice_and_where_it_stands(scenario):
    sheet = scenario.what_is_known()
    assert len(sheet.splitlines()) == len(scenario.option_ids)
    for data in scenario.options_data.values():
        assert f"- {data['name']}" in sheet
        for position in data["positions"]:
            assert position["issue"] in sheet
            assert position["stance"].rstrip(".") in sheet
        for fact in data.get("facts", []):
            assert fact in sheet


def test_the_sheet_is_read_in_the_order_it_is_asked_for(scenario):
    order = list(reversed(scenario.option_ids))
    sheet = scenario.what_is_known(order)
    places = [sheet.index(f"- {scenario.options_data[o]['name']}") for o in order]
    assert places == sorted(places)


def test_a_conviction_is_told_whole():
    """Half of it is how "sentenced to twelve years" becomes "served twelve"."""
    sheet = load_nj11_scenario().what_is_known()
    assert "Sentenced in February 2003 to 12 years and 7 months" in sheet
    assert "served about six years" in sheet


def test_every_prompt_of_a_run_carries_the_sheet_and_the_rule(monkeypatch):
    seen = []
    was = MockProvider.call_agent

    async def listen(self, system_prompt, messages, *args, **kwargs):
        seen.append((system_prompt, messages[0]["content"]))
        return await was(self, system_prompt, messages, *args, **kwargs)

    monkeypatch.setattr(MockProvider, "call_agent", listen)
    stage = Stage(load_nj11_scenario(), "dover")
    assert len(seen) == sum(a.definition.tier == "voice" for a in stage.people)
    for system, _ in seen:
        assert "--- WHAT IS KNOWN ---\n- " in system
        assert "none of the three has ever been in Congress" in system
        assert ONLY_WHAT_YOU_ARE_TOLD in system


@pytest.mark.parametrize(
    ("line", "said"),
    [
        ('"Sit. Eat. We\'ll talk."', "Sit. Eat. We'll talk."),
        ("“Sit. Eat. We’ll talk.”", "Sit. Eat. We’ll talk."),
        # Somebody else's words, at one end or both, are part of the line.
        ("“Sit,” she said. “Eat.”", "“Sit,” she said. “Eat.”"),
        ("Everybody says “abolish.”", "Everybody says “abolish.”"),
        ("Sit. Eat.", "Sit. Eat."),
    ],
)
def test_a_line_loses_the_marks_a_model_puts_round_all_of_it(line, said):
    assert unwrapped(line) == said
