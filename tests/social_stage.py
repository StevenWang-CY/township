"""One town set up for a test: residents with their first opinions, the minds
and words bound to the scenario, and shortcuts for putting two people in front
of each other."""

from __future__ import annotations

import asyncio

from backend.core.event_bus import EventBus
from backend.core.scenario import RoundSpec
from backend.core.types import AgentState, Opinion, Thread
from backend.providers.mock import MockProvider
from backend.simulation import exchange
from backend.simulation.encounters import Encounter, Town
from backend.simulation.orchestrator import SimulationOrchestrator
from backend.simulation.round_manager import RoundManager


class Stage:
    def __init__(self, scenario, town: str) -> None:
        self.scenario, self.town = scenario, town
        self.bus = EventBus()
        self.provider = MockProvider()
        states = SimulationOrchestrator(self.provider, self.bus, scenario).agent_states
        self.manager = RoundManager(self.provider, self.bus, scenario)
        self.ctx = self.manager.ctx
        self.mind, self.library = self.ctx.mind, self.ctx.library
        self.people = states[town]
        asyncio.run(self.manager.opinions.seed_all(self.people, 0))
        self.by_id = {a.agent_id: a for a in self.people}
        for agent in self.people:
            agent.current_town = town

    def __getitem__(self, agent_id: str) -> AgentState:
        return self.by_id[agent_id]

    def log(self, kind: str) -> list:
        return [e for e in self.bus.get_event_log() if e.type == kind]

    # ── Arranging things ─────────────────────────────────────────────────

    def settle_on(self, agent: AgentState, option: str, lead: float = 0.5) -> None:
        """Make someone hold ``option`` by ``lead`` over everything else."""
        utilities = agent.beliefs.utilities
        for o in utilities:
            utilities[o] = lead if o == option else 0.0
        agent.beliefs.last_top = option
        agent.opinions.append(
            Opinion(candidate=option, confidence=60, reasoning="", top_issues=[], round_number=0)
        )
        agent.arguments = {}
        self.mind.know(agent)

    def on_the_fence(self, agent: AgentState) -> None:
        self.settle_on(agent, self.scenario.option_ids[0], lead=0.0)
        agent.beliefs.last_top = self.scenario.undecided_id
        agent.opinions[-1] = agent.opinions[-1].model_copy(
            update={"candidate": self.scenario.undecided_id}
        )
        agent.arguments = {}
        self.mind.know(agent)

    def knows(self, agent: AgentState, argument_id: str, strength: float = 0.6) -> None:
        held = self.mind.know(agent)
        held[argument_id] = held.get(argument_id) or type(next(iter(held.values())))()
        held[argument_id].strength, held[argument_id].answered = strength, 0.0

    def forgets(self, agent: AgentState, *argument_ids: str) -> None:
        for argument_id in argument_ids:
            self.mind.know(agent).pop(argument_id, None)

    # ── Doing things ─────────────────────────────────────────────────────

    def meetings(self, round_num: int, people: list[AgentState] | None = None) -> list[Encounter]:
        data = self.scenario.towns[self.town]
        return Town(self.mind, self.town, data, round_num, people or self.people).encounters()

    def plan(self, meeting: Encounter, round_num: int = 1) -> exchange.Exchange:
        return exchange.plan(self.mind, meeting, round_num)

    def play(self, *people: AgentState, round_num: int = 1, thread: Thread | None = None, **how):
        """Play one meeting and return the record everyone in it keeps, if
        anybody said a word."""
        meeting = Encounter(list(people), people[0].current_location, thread=thread, **how)
        spec = RoundSpec(round=round_num, clock="12:30", phases=["converse"])
        asyncio.run(self.manager.stage.play_all([meeting], self.town, round_num, spec, self.people))
        kept = [c for c in people[0].conversations if c.round_number == round_num]
        return kept[-1] if kept else None

    def hear(self, listener, speaker, argument_id, *, role="respondent", round_num=1, ref="conv:t"):
        return self.mind.hear(
            listener,
            speaker,
            self.library[argument_id],
            role=role,
            ref=ref,
            round_num=round_num,
            salience={},
        )
