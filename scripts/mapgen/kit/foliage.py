"""What grows, and what the year does to it.

Living things are painted once, in summer. Each family of leaves owns five
colours that nothing else in either sheet uses, so the seasonal palette table
(``seasons.py``) can swap a whole family at a stroke: a cherry is five pinks
in April, five greens in July, and in January the same texels are the haze of
a bare crown, with the branches that summer hid (``BOUGH``) turned to bark.
"""

from __future__ import annotations

from .brush import RGB, hx, ramp

SEASONS = ("spring", "summer", "autumn", "winter")

#: family -> season -> colours, dark to light. The summer row is what the
#: painters use and is therefore the key of the table.
LEAVES: dict[str, dict[str, tuple[RGB, ...]]] = {
    # maples and limes along a street
    "maple": {
        "spring": ramp("#3b5b47", "#57804f", "#7f9f57", "#a7b961", "#cfd07b"),
        "summer": ramp("#24413a", "#345e4b", "#4e7c55", "#75995a", "#a0b462"),
        "autumn": ramp("#5a2d2b", "#8b4733", "#b66c3d", "#d6964e", "#ecc070"),
        "winter": ramp("#4a4049", "#695d60", "#847875", "#9f948b", "#b8ada0"),
    },
    # the grand old ones
    "oak": {
        "spring": ramp("#34513f", "#4e7049", "#738f50", "#9bab5b", "#c3c171"),
        "summer": ramp("#213b37", "#305648", "#487151", "#6a8e55", "#93a95d"),
        "autumn": ramp("#482d27", "#6e4531", "#97673d", "#bb8d4e", "#d9b36c"),
        "winter": ramp("#463c43", "#62575b", "#7c716f", "#958a83", "#aea396"),
    },
    # cherries: blossom before leaf
    "cherry": {
        "spring": ramp("#875368", "#b67a8a", "#d9a6ab", "#eecac8", "#fbe7e1"),
        "summer": ramp("#294539", "#3d6451", "#5c8159", "#849f5e", "#a9b768"),
        "autumn": ramp("#5b2c36", "#8c4541", "#b86b4e", "#d6935e", "#ebbc7e"),
        "winter": ramp("#4b4048", "#6b5e60", "#877a77", "#a3968e", "#bcb0a4"),
    },
    # dogwood and pear: white in spring, wine in autumn
    "dogwood": {
        "spring": ramp("#747f72", "#a4ac96", "#d1d3bc", "#ebe8d6", "#fbf8ed"),
        "summer": ramp("#28443b", "#3b614b", "#597f56", "#7e9b5d", "#a4b567"),
        "autumn": ramp("#4c2737", "#76394a", "#9f5450", "#c17b5e", "#dca77a"),
        "winter": ramp("#483e46", "#665a5e", "#817573", "#9c9089", "#b5a99d"),
    },
    # birches: thin leaves, gold in October
    "birch": {
        "spring": ramp("#46684d", "#678c56", "#90ac61", "#b6c670", "#d9da93"),
        "summer": ramp("#33594a", "#4b7956", "#6d965d", "#93b067", "#b8c77b"),
        "autumn": ramp("#79542a", "#a97c38", "#d0a64e", "#e8c973", "#f6e3a4"),
        "winter": ramp("#50474e", "#706566", "#8c817d", "#a99e95", "#c4b9ac"),
    },
    # spruce, pine and the clipped evergreens
    "fir": {
        "spring": ramp("#203a38", "#2e5249", "#436d59", "#608a69", "#8dab7e"),
        "summer": ramp("#1d3636", "#2a4d47", "#3b6657", "#557f67", "#7c9c7a"),
        "autumn": ramp("#1e3634", "#2b4c45", "#3d6453", "#587c62", "#7d9774"),
        "winter": ramp("#22393d", "#315050", "#476a65", "#698881", "#a9bdb4"),
    },
    # privet and box: hedges, balls, the green in a window box
    "hedge": {
        "spring": ramp("#2c4a40", "#3f674a", "#5b8351", "#7f9d59", "#abb868"),
        "summer": ramp("#27433b", "#3a5f4b", "#557b53", "#7c995b", "#a1b265"),
        "autumn": ramp("#33432f", "#505f3a", "#747c46", "#9a9853", "#bcb268"),
        "winter": ramp("#31433f", "#4a5d50", "#6b7a63", "#8f9778", "#afb191"),
    },
    # flowering shrubs: forsythia first, then green, then embers
    "forsythia": {
        "spring": ramp("#7d6a2f", "#ac9239", "#d5b94c", "#ecd56d", "#f9ebaa"),
        "summer": ramp("#2a463c", "#3f654c", "#5e8357", "#879f5f", "#adb969"),
        "autumn": ramp("#5f3a2b", "#8a5a34", "#b08041", "#cfa653", "#e6ca79"),
        "winter": ramp("#4e444a", "#6e6263", "#8a7e7a", "#a69a91", "#bfb3a7"),
    },
    # winter wheat: up in April, ripe in July, stubble by October
    "wheat": {
        "spring": ramp("#456a45", "#628a4e", "#7fa458", "#9cb966", "#bccc82"),
        "summer": ramp("#8a6a35", "#b38f45", "#cfae5e", "#e3c97f", "#f3e3ae"),
        "autumn": ramp("#7f6a49", "#a08a62", "#b8a279", "#cbb890", "#ddcfac"),
        "winter": ramp("#5f6f55", "#7d8b68", "#98a37d", "#b1b894", "#cdd0b0"),
    },
    # azalea and hydrangea: colour at knee height
    "azalea": {
        "spring": ramp("#7c4560", "#a86482", "#cc8ba0", "#e6b5bd", "#f7dcd9"),
        "summer": ramp("#5f5f86", "#7f82a6", "#a2a6c0", "#c5c8d5", "#e3e4e5"),
        "autumn": ramp("#5b4a44", "#7d6655", "#9f8769", "#bda785", "#d6c6a6"),
        "winter": ramp("#54494c", "#736665", "#90827b", "#ab9e92", "#c5b9aa"),
    },
}

#: Bark that shows once the leaves are down.
BARE = hx("#4a3b3b")
#: family -> leaf colour -> its twin: the same green to the eye (one level
#: of blue apart), laid where a branch runs through the crown. The table
#: moves the twin with its leaf all year and turns it to bark in winter.
BOUGH: dict[str, dict[RGB, RGB]] = {
    name: {c: (c[0], c[1], c[2] + 1) for c in LEAVES[name]["summer"][:4]} for name in ("maple", "oak", "cherry", "dogwood", "birch")
}
#: Orchard fruit: blossom, green, ripe, gone. (shade, light)
FRUIT: dict[str, tuple[RGB, RGB]] = {
    "spring": ramp("#dba9ad", "#fbe9e4"),
    "summer": ramp("#8f9a4a", "#bdc06a"),
    "autumn": ramp("#96403a", "#c96f57"),
    "winter": ramp("#6a5d5f", "#857976"),
}
#: Bedding: tulips, geraniums, asters, and what the frost left. Two colours
#: of flower, each (shade, light).
PETALS: dict[str, tuple[RGB, RGB, RGB, RGB]] = {
    "spring": ramp("#c98a3c", "#f0cf7c", "#b4646f", "#e6a9a8"),
    "summer": ramp("#b7654f", "#e0a07f", "#c9b78f", "#f3ead0"),
    "autumn": ramp("#8d5a7a", "#bb8ca6", "#b97b39", "#e2b568"),
    "winter": ramp("#8f8574", "#b5ab97", "#7d8272", "#a5a892"),
}
#: The lighter lawn, long in the blade: shade, blade, light. These are the
#: shades ``seasons.py`` gives the older sheet's light grass.
MEADOW: dict[str, tuple[RGB, RGB, RGB]] = {
    "spring": ramp("#a5bc5f", "#b8c26a", "#cbcc78"),
    "summer": ramp("#99b15c", "#adb866", "#bfc274"),
    "autumn": ramp("#afa566", "#baac70", "#c7b880"),
    "winter": ramp("#b9b290", "#c4bb9a", "#d2c9aa"),
}


def families(season: str) -> list[RGB]:
    """Every seasonal colour of the kit, in a fixed order."""
    out: list[RGB] = []
    for name, rows in LEAVES.items():
        out += rows[season]
        for i, twin in enumerate(BOUGH.get(name, {}).values()):
            out.append(twin if season == "summer" else BARE if season == "winter" else rows[season][i])
    return [*out, *FRUIT[season], *PETALS[season], *MEADOW[season]]


def table(season: str) -> list[tuple[RGB, RGB]]:
    """The kit's rows of the seasonal palette: painted colour -> shown colour."""
    return list(zip(families("summer"), families(season), strict=True))
