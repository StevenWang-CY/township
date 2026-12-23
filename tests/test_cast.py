"""Looks: the two sides of the wardrobe agree, every authored look is valid,
nobody is missing from the cast, and no two voices of a town look alike."""

from __future__ import annotations

import json
import re
import typing
from pathlib import Path

import pytest
from conftest import REPO_ROOT

from backend.core import looks
from backend.core.agent_loader import agent_id_from_name
from backend.core.looks import CastSpec, LookSpec
from backend.core.scenario import load_scenario

LOOK_TS = Path(REPO_ROOT) / "frontend" / "src" / "game" / "people" / "look.ts"
PACKAGES = sorted(p.parent for p in (Path(REPO_ROOT) / "scenarios").glob("*/cast.json"))

#: The TypeScript list each Python one mirrors.
MIRRORED = {
    "HAIR_STYLES": looks.HairStyle,
    "HAIR_COLORS": looks.HairColor,
    "FACIAL_HAIR": looks.FacialHair,
    "HEADWEAR": looks.Headwear,
    "TOPS": looks.Top,
    "BOTTOMS": looks.Bottom,
    "PROPS": looks.Prop,
    "CLOTH_COLORS": looks.ClothColor,
}


def _listed(source: str, name: str) -> list[str]:
    body = re.search(rf"export const {name} = \[(.*?)\] as const", source, re.S)
    assert body, f"look.ts no longer exports {name}"
    return re.findall(r'"([a-z]+)"', body.group(1))


@pytest.mark.parametrize("name", MIRRORED)
def test_the_player_and_the_package_share_one_wardrobe(name):
    source = LOOK_TS.read_text(encoding="utf-8")
    assert _listed(source, name) == list(typing.get_args(MIRRORED[name])), name


def test_a_look_has_the_same_fields_on_both_sides():
    source = LOOK_TS.read_text(encoding="utf-8")
    body = re.search(r"export interface Look \{(.*?)\n\}", source, re.S).group(1)
    assert set(re.findall(r"^  (\w+):", body, re.M)) == set(LookSpec.model_fields)


def test_scenarios_ship_a_cast():
    assert PACKAGES


@pytest.fixture(scope="module", params=PACKAGES, ids=lambda p: p.name)
def package(request):
    cast = CastSpec.model_validate(json.loads((request.param / "cast.json").read_text("utf-8")))
    return load_scenario(request.param), cast


def test_everyone_in_the_roster_has_a_look(package):
    scenario, cast = package
    roster = {agent_id_from_name(d.name) for people in scenario.agents.values() for d in people}
    missing = sorted(roster - set(cast.looks))
    assert not missing, (
        f"cast.json has no look for {missing}. A few words each will do: "
        "docs/scenario-format.md, 'What residents look like'."
    )
    assert set(cast.looks) | set(cast.partners) <= roster


def test_couples_have_two_bodies(package):
    """A persona written as two people is drawn as two people, and only those."""
    scenario, cast = package
    couples = {
        agent_id_from_name(d.name)
        for people in scenario.agents.values()
        for d in people
        if " & " in d.name
    }
    assert set(cast.partners) == couples


def test_no_two_voices_of_a_town_look_alike(package):
    scenario, cast = package
    for town, people in scenario.agents.items():
        worn: dict[tuple, str] = {}
        for d in people:
            look = cast.looks.get(agent_id_from_name(d.name))
            if d.tier != "voice" or look is None:
                continue
            # What tells people apart from across a street.
            seen = (look.hair, look.hairColor, look.headwear, look.top, look.topColor)
            assert seen not in worn, f"{town}: {d.name} looks like {worn.get(seen)}"
            worn[seen] = d.name
