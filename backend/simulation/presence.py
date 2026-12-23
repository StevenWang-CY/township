"""
Which town everybody is in this beat, and what took them there.

Nobody ever talks to someone in another town: they go. Four things take a
resident across a town line: a stop in their own routine, something that is on
(a debate, a fair), an errand to somebody who lives there, and a visit to an
old friend. Seeds, read-outs and ballots happen at home, and on market
mornings nobody leaves town.

A pure function of the residents, the plan and the seed: the only thing it
writes is where people are, and the thread a visitor carries.
"""

from __future__ import annotations

import random

from backend.core.agent_loader import agent_id_from_name
from backend.core.scenario import RoundSpec, Scenario
from backend.core.types import AgentMovedEvent, AgentState, CivicAgentState, Thread

from . import constants as C
from . import threads, whereabouts
from .persuasion import Persuasion, lot

#: The beats people travel for, and the events worth a trip from the next town.
_TRAVELS = frozenset({"converse", "news"})
_DRAWS_VISITORS = frozenset({"debate", "town_hall", "fair", "rally"})
#: How many go to a hosted event from every other town.
_EVENT_VOICES = 2
_EVENT_NEIGHBORS = 3
#: The evenings old friends visit when a run has a calendar.
_VISITING_DAYS = frozenset({"wednesday", "saturday"})

Trips = dict[str, tuple[str, str | None]]  # agent id -> (town, landmark there)


class Presence:
    def __init__(self, scenario: Scenario, directory: threads.Directory, mind: Persuasion) -> None:
        self.scenario = scenario
        self.towns = scenario.towns
        self.directory = directory
        self.mind = mind

    def settle(
        self, spec: RoundSpec, states: dict[str, list[AgentState]], plan: list[RoundSpec]
    ) -> tuple[dict[str, list[AgentState]], list[AgentMovedEvent]]:
        """Put every resident of ``states`` in one town. Returns who is where,
        and one move per change of town for the stage to show."""
        trips = self._trips(spec, states, plan)
        present: dict[str, list[AgentState]] = {town: [] for town in states}
        moves = []
        for home, people in states.items():
            for agent in people:
                town, place = trips.get(agent.agent_id, (home, None))
                if town != (agent.current_town or home):
                    moves.append(self._cross(agent, town, place, spec))
                agent.current_town = town
                present[town].append(agent)
        for people in present.values():
            people.sort(key=lambda a: a.agent_id)
        return present, moves

    def _cross(
        self, agent: AgentState, town: str, place: str | None, spec: RoundSpec
    ) -> AgentMovedEvent:
        """The move of someone changing towns: to whoever or whatever brought
        them, else to wherever they would be at this hour."""
        data = self.towns[town]
        spot = (
            whereabouts.landmark(data, place)
            or whereabouts.spot_for(agent, town, self.towns, spec, self.scenario.id)
            or whereabouts.landmark(data, agent.current_location)
        )
        came_from, agent.current_location = agent.current_location, spot["name"]
        return AgentMovedEvent(
            agent_id=agent.agent_id,
            agent_name=agent.definition.name,
            town=town,
            home_town=agent.definition.town,
            from_location=came_from,
            to_location=spot["name"],
            x=spot.get("x"),
            y=spot.get("y"),
        )

    # ── What takes people out of town ────────────────────────────────────

    def _trips(
        self, spec: RoundSpec, states: dict[str, list[AgentState]], plan: list[RoundSpec]
    ) -> Trips:
        event = spec.event or {}
        if (
            "seed" in spec.phases
            or not _TRAVELS & set(spec.phases)
            or event.get("kind") == "market"
        ):
            return {}
        live = {
            a.agent_id: a
            for people in states.values()
            for a in people
            if a.state != CivicAgentState.ERROR
        }
        trips: Trips = {}
        if event.get("kind") in _DRAWS_VISITORS and event.get("host_town") in states:
            self._to_the_event(spec, str(event["host_town"]), live, trips)
        for agent in live.values():
            where = whereabouts.place_of(agent, spec.clock_tuple(), spec.weekday, self.towns)
            away = where and where[0] in states and where[0] != agent.definition.town
            if away and agent.agent_id not in trips:
                trips[agent.agent_id] = where
        if "converse" in spec.phases:
            expected: set[str] = set()  # people somebody is coming to see stay put
            self._visits(spec, plan, live, trips, expected)
            self._errands(spec, len(plan), live, trips, expected)
        return trips

    def _to_the_event(
        self, spec: RoundSpec, host: str, live: dict[str, AgentState], trips: Trips
    ) -> None:
        for town in sorted({a.definition.town for a in live.values()} - {host}):
            rng = random.Random(f"{self.scenario.id}|presence|{spec.round}|{town}")
            for tier, places in (("voice", _EVENT_VOICES), ("neighbor", _EVENT_NEIGHBORS)):
                pool = sorted(
                    i
                    for i, a in live.items()
                    if a.definition.town == town
                    and (a.definition.tier == "voice") == (tier == "voice")
                )
                for agent_id in rng.sample(pool, min(places, len(pool))):
                    trips[agent_id] = (host, None)

    def _go_to(
        self,
        guest: AgentState,
        friend: AgentState,
        spec: RoundSpec,
        trips: Trips,
        expected: set[str],
    ) -> bool:
        """Send ``guest`` to wherever ``friend`` is, unless either is taken."""
        town = trips.get(friend.agent_id, (friend.definition.town, None))[0]
        if guest.agent_id in trips or guest.agent_id in expected or town == guest.definition.town:
            return False
        spot = whereabouts.spot_for(friend, town, self.towns, spec, self.scenario.id)
        trips[guest.agent_id] = (town, spot["name"] if spot else friend.current_location)
        expected.add(friend.agent_id)
        return True

    def _errands(
        self,
        spec: RoundSpec,
        total_rounds: int,
        live: dict[str, AgentState],
        trips: Trips,
        expected: set[str],
    ) -> None:
        """Someone with business in the next town makes the trip when they can."""
        voices = [a for a in live.values() if a.definition.tier == "voice"]
        for agent in sorted(voices, key=lambda a: lot(spec.round, a.agent_id, "trip")):
            threads.errands_due(agent, spec.round, total_rounds, self.directory, self.mind)
            rng = random.Random(f"{self.scenario.id}|trip|{spec.round}|{agent.agent_id}")
            for errand in threads.live_errands(agent, spec.round):
                friend = live.get(errand.other)
                if friend is None or friend.definition.town == agent.definition.town:
                    continue
                if rng.random() < C.ERRAND_TRIP and self._go_to(
                    agent, friend, spec, trips, expected
                ):
                    break

    def _visits(
        self,
        spec: RoundSpec,
        plan: list[RoundSpec],
        live: dict[str, AgentState],
        trips: Trips,
        expected: set[str],
    ) -> None:
        """The package's cross-town friendships. Half of them meet on each
        visiting night, and they take turns doing the travelling. If the day has
        already put one of them in the other's town, that is the visit."""
        nights = [r.round for r in plan if self._is_visiting_night(r)]
        if spec.round not in nights:
            return
        night = nights.index(spec.round)
        for n, pair in enumerate(self.scenario.config.cross_town_pairs):
            people = [live.get(agent_id_from_name(name)) for name in pair.agents[:2]]
            if n % 2 != night % 2 or None in people:
                continue
            friend, guest = people if (night // 2 + n) % 2 else reversed(people)
            for one, two in ((guest, friend), (friend, guest)):
                there = trips.get(one.agent_id, (None, None))[0] == two.definition.town
                if there and two.agent_id not in trips:
                    guest, friend = one, two
                    expected.add(friend.agent_id)
                    break
            else:
                if not self._go_to(guest, friend, spec, trips, expected):
                    continue
            guest.threads.append(
                Thread(
                    id=f"visit:{n}:{spec.round}",
                    kind="errand",
                    owner=guest.agent_id,
                    other=friend.agent_id,
                    text=pair.connection,
                    opened_round=spec.round,
                    due_round=spec.round,
                    ref=f"pair:{n}",
                )
            )

    def _is_visiting_night(self, spec: RoundSpec) -> bool:
        if "converse" not in spec.phases:
            return False
        if spec.day is None:
            return spec.round in self.scenario.config.gossip_rounds
        return spec.beat == "evening" and spec.weekday in _VISITING_DAYS
