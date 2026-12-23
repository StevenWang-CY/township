"""
Where everybody is at a given hour, read off their own routines.

Conversations start from here: people talk to whoever is standing next to
them. A routine stop that opens with a weekday ("Tuesdays: coffee with
Gordon") only happens that day. A stop in another town is a trip there: an
explicit commute ("dover: Factory") waits for a working day, and a place only
another town has ("Rocco's Slice House") is simply across the river. A hosted
event (a debate, a fair) pulls a good part of the town to one place. All of
it is a pure function of the persona, the clock and the scenario.
"""

from __future__ import annotations

import hashlib
import math
import re

from backend.core.scenario import RoundSpec
from backend.core.types import AgentState

WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
_WEEKDAY_RE = re.compile(rf"\b({'|'.join(WEEKDAYS)})s?\b", re.IGNORECASE)

#: Where an event of each kind would be held: words in a landmark's name, best first.
_VENUES: dict[str, tuple[str, ...]] = {
    "debate": ("town hall", "village hall", "municipal", "community", "library", "school"),
    "town_hall": ("town hall", "village hall", "municipal", "community", "library", "school"),
    "rally": ("plaza", "square", "green", "community", "park", "town hall"),
    "market": ("market", "plaza", "square", "green", "park"),
    "fair": ("fields", "green", "market", "park", "plaza"),
}
#: The share of a town that turns out when something is on.
TURNOUT = {"voice": 0.75, "neighbor": 0.55}


def _minutes(entry: dict) -> int | None:
    hour, _, minute = str(entry.get("time", "")).partition(":")
    if not (hour.isdigit() and minute.isdigit()):
        return None
    return int(hour) * 60 + int(minute)


def _applies(entry: dict, weekday: str | None) -> bool:
    """Does this stop happen today? Without a calendar every day is any day."""
    if weekday is None:
        return True
    if ": " in str(entry.get("location", "")) and weekday in ("saturday", "sunday"):
        return False
    activity = str(entry.get("activity", ""))
    # Only a stop that opens with its day belongs to that day: "Friday pizza
    # with Eileen" does, "Tea at ten; Thursdays with Gordon" is every morning.
    lead = _WEEKDAY_RE.search(activity[:14])
    return lead is None or weekday in {d.lower() for d in _WEEKDAY_RE.findall(activity)}


def stop_at(routine: list[dict], clock: tuple[int, int] | None, weekday: str | None) -> dict | None:
    """The routine entry someone is on at ``clock``: the latest one begun, or
    last night's when the day has not started yet."""
    today = [e for e in routine if _minutes(e) is not None and str(e.get("location") or "").strip()]
    today = [e for e in today if _applies(e, weekday)] or today
    if not today:
        return None
    today.sort(key=lambda e: _minutes(e) or 0)
    if clock is None:
        return today[0]
    now = clock[0] * 60 + clock[1]
    begun = [e for e in today if (_minutes(e) or 0) <= now]
    return begun[-1] if begun else today[-1]


def place_of(
    agent: AgentState, clock: tuple[int, int] | None, weekday: str | None, towns: dict
) -> tuple[str, str] | None:
    """(town, landmark) of a resident's routine at ``clock``."""
    entry = stop_at(agent.definition.routine, clock, weekday)
    if entry is None:
        return None
    home = agent.definition.town
    where = str(entry["location"]).strip()
    host, sep, stop = where.partition(": ")
    if sep and stop and host in towns:
        return host, stop
    if landmark(towns.get(home, {}), where) is None:
        across = next((t for t in sorted(towns) if landmark(towns[t], where)), None)
        if across:
            return across, where
    return home, where


def landmark(town: dict, name: str | None) -> dict | None:
    return next((lm for lm in town.get("landmarks", []) if lm["name"] == name), None)


def venue(town: dict, kind: str) -> str | None:
    """The landmark an event of this kind takes place at, if the town has one."""
    places = [
        lm["name"] for lm in town.get("landmarks", []) if lm.get("type") not in ("road", "water")
    ]
    for word in _VENUES.get(kind, ()):
        for name in places:
            if word in name.lower():
                return name
    return None


def spot_for(
    agent: AgentState, town_id: str, towns: dict, spec: RoundSpec, scenario_id: str
) -> dict | None:
    """The landmark someone stands at this beat while in ``town_id``: whatever
    is on, then their routine. None when they have no reason to move."""
    town = towns[town_id]
    visiting = agent.definition.town != town_id
    event = spec.event or {}
    if event.get("host_town") == town_id and "converse" in spec.phases:
        held_at = venue(town, str(event.get("kind")))
        if held_at and (visiting or turns_out(agent, scenario_id, spec.round)):
            return landmark(town, held_at)
    where = place_of(agent, spec.clock_tuple(), spec.weekday, towns)
    stop = landmark(town, where[1]) if where and where[0] == town_id else None
    if stop:
        return stop
    if landmark(town, agent.current_location):
        return None
    usual = [landmark(town, entry.get("location")) for entry in agent.definition.routine]
    return next((s for s in usual if s), None) or town["landmarks"][0]


def turns_out(agent: AgentState, scenario_id: str, round_num: int) -> bool:
    """Whether this resident is among those who come when something is on."""
    text = f"{scenario_id}|{round_num}|turnout|{agent.agent_id}"
    lot = int(hashlib.sha256(text.encode()).hexdigest()[:8], 16) / 2**32
    return lot < TURNOUT[agent.definition.tier]


def distance(town: dict, a: str, b: str) -> float:
    """Pixels between two landmarks; unknown places are taken to be far."""
    one, two = landmark(town, a), landmark(town, b)
    if a == b:
        return 0.0
    if one is None or two is None:
        return 600.0
    return math.dist(_middle(one), _middle(two))


def _middle(lm: dict) -> tuple[float, float]:
    return lm["x"] + lm.get("width", 0) / 2, lm["y"] + lm.get("height", 0) / 2
