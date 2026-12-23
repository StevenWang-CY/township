"""
Looks: how a scenario package says what its residents look like.

A package may ship ``cast.json``::

    {
      "looks":    { "<agent-id>": { "skin": 4, "hair": "curly", ... } },
      "partners": { "<agent-id>": { ... } }
    }

``looks`` describes one resident each; ``partners`` gives the second body of a
persona written as a couple. The player paints everyone from this at the
tiles' own resolution (``frontend/src/game/people``), so a look is a few
words, never an image. Residents without an entry get an ordinary, stable
look derived from their own age and work.

The vocabulary below mirrors ``frontend/src/game/people/look.ts``;
``tests/test_cast.py`` keeps the two in step.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

HairStyle = Literal[
    "short", "crop", "buzz", "curly", "afro", "wavy", "bob", "long", "ponytail",
    "bun", "updo", "braids", "locs", "balding", "bald",
]  # fmt: skip
HairColor = Literal["black", "darkbrown", "brown", "auburn", "red", "blond", "grey", "white"]
FacialHair = Literal["none", "stubble", "mustache", "beard", "whitebeard"]
Headwear = Literal[
    "none", "cap", "flatcap", "beanie", "visor", "sunhat", "hardhat", "chefhat",
    "kippah", "headscarf", "turban",
]  # fmt: skip
Top = Literal[
    "tee", "shirt", "buttoned", "polo", "blouse", "sweater", "cardigan", "hoodie",
    "vest", "blazer", "suit", "jacket", "coat", "scrubs", "apron", "overalls",
    "hivis", "uniform", "clerical", "kurta", "dress",
]  # fmt: skip
Bottom = Literal["trousers", "slacks", "jeans", "shorts", "skirt", "longskirt"]
Prop = Literal[
    "none", "cane", "tote", "briefcase", "clipboard", "book", "phone", "coffee",
    "toolbox", "stethoscope", "camera", "backpack",
]  # fmt: skip
ClothColor = Literal[
    "cream", "white", "oat", "sand", "khaki", "mustard", "ochre", "rust", "brick",
    "maroon", "berry", "rose", "blush", "coral", "plum", "lavender", "slate", "navy",
    "denim", "teal", "mint", "sage", "moss", "forest", "charcoal", "stone", "brown",
    "black", "hivis",
]  # fmt: skip


class LookSpec(BaseModel):
    """One resident's appearance. Field names match the TypeScript ``Look``."""

    model_config = ConfigDict(extra="forbid")

    skin: int = Field(ge=1, le=8)
    hair: HairStyle = "short"
    hairColor: HairColor = "darkbrown"
    facialHair: FacialHair = "none"
    eyewear: bool = False
    headwear: Headwear = "none"
    top: Top = "shirt"
    topColor: ClothColor = "sage"
    bottom: Bottom = "trousers"
    bottomColor: ClothColor = "charcoal"
    accent: ClothColor = "slate"
    prop: Prop = "none"
    build: Literal["slim", "average", "broad"] = "average"
    height: Literal["short", "average", "tall"] = "average"
    elder: bool = False


class CastSpec(BaseModel):
    """The ``cast.json`` document."""

    model_config = ConfigDict(extra="forbid")

    looks: dict[str, LookSpec] = Field(default_factory=dict)
    partners: dict[str, LookSpec] = Field(default_factory=dict)

    def check_roster(self, agent_ids: set[str]) -> None:
        """A look for somebody who does not exist is a typo worth stopping on."""
        unknown = sorted((set(self.looks) | set(self.partners)) - agent_ids)
        if unknown:
            raise ValueError(f"cast.json describes unknown residents: {unknown}")
