"""
What every part of a town's round shares: the scenario and the minds bound to
it, the way to the model, and the seeded dice.

One ``Context`` belongs to one town's ``RoundManager``. Nothing on it needs
saving except the town's salience, which the orchestrator checkpoints.
"""

from __future__ import annotations

import asyncio
import copy
import hashlib
import itertools
import json
import logging
import random
from collections.abc import Awaitable
from pathlib import Path

from backend.community.typeset import typeset
from backend.core.agent_loader import agent_id_from_name
from backend.core.event_bus import EventBus
from backend.core.scenario import RoundSpec, Scenario
from backend.core.types import AgentState, CivicAgentState, InfluenceRef, Opinion, OpinionTrigger
from backend.tools.schemas import build_tools, read_answer

from . import prompts, threads
from .accounts import Accounts
from .arguments import ArgumentLibrary
from .influence import InfluenceModel
from .persuasion import Persuasion
from .words import Words

logger = logging.getLogger(__name__)

#: Rotating every order of more options than this buys nothing.
_ORDERS_UP_TO = 5


def load_community(scenario: Scenario) -> dict:
    """The package's optional community.json (town mixes, small talk)."""
    path = Path(scenario.scenario_dir) / "community.json"
    if path.is_file() and not path.is_symlink():
        return json.loads(path.read_text(encoding="utf-8"))
    return {}


class Context:
    def __init__(self, client, bus: EventBus, scenario: Scenario) -> None:
        self.client = client
        self.bus = bus
        self.scenario = scenario
        self.towns = scenario.towns
        self.names = {
            agent_id_from_name(d.name): d.name for rows in scenario.agents.values() for d in rows
        }
        self.model = InfluenceModel(scenario)
        self.library = ArgumentLibrary(scenario, self.model)
        self.mind = Persuasion(self.model, self.library)
        self.words = Words(scenario, self.mind, load_community(scenario), self.names)
        self.accounts = Accounts(scenario, self.mind, self.words)
        self.directory = threads.Directory(scenario.agents, agent_id_from_name)
        self._registry = build_tools(scenario)
        self._called = self._names_of_stances()
        self._orders = self._option_orders()
        # The beat being played.
        self.spec: RoundSpec | None = None
        self.weather: str | None = None
        # Rounds in the whole plan (not a capped run), for goals told by stage.
        self.plan_rounds = scenario.total_rounds
        # What each town is talking about: issue -> share of attention, and
        # what has come up so far this beat.
        self.salience: dict[str, dict[str, float]] = {}
        self._came_up: dict[str, dict[str, float]] = {}
        # Providers that render the engine's own words (the mock) get them as a
        # kwarg; every other provider keeps the plain contract.
        self._takes_prior = bool(getattr(client, "supports_engine_prior", False))

    # ── Chance ───────────────────────────────────────────────────────────

    def rng(self, purpose: str, town: str, round_num: int) -> random.Random:
        """Every choice is drawn from a generator named for what it decides, so
        two runs of a package choose alike and towns never share a stream."""
        return random.Random(f"{self.scenario.id}|{town}|{round_num}|{purpose}")

    def seed(self, round_num: int) -> str:
        return f"{self.scenario.id}|{round_num}"

    # ── The model ────────────────────────────────────────────────────────

    async def call(self, *, prior: dict | None = None, **kwargs) -> dict:
        """One call to the provider, which answers for its own failures. One that
        raises has failed like any other, and nobody loses a talk over it."""
        if prior is not None and self._takes_prior:
            kwargs["prior"] = prior
        try:
            return await self.client.call_agent(**kwargs) or {}
        except Exception as e:
            logger.exception("The provider raised")
            return {"stop_reason": "error", "error": f"{type(e).__name__}: {e}"}

    async def each(self, agents: list[AgentState], asking: list[Awaitable]) -> list:
        """Ask everyone at once. One person's trouble is not the town's: theirs
        comes back as None, and they sit the rest of the hour out."""
        answers = await asyncio.gather(*asking, return_exceptions=True)
        for n, (agent, answer) in enumerate(zip(agents, answers, strict=True)):
            if isinstance(answer, BaseException):
                logger.error("Nothing came of asking %s", agent.agent_id, exc_info=answer)
                agent.state, answers[n] = CivicAgentState.ERROR, None
        return answers

    def tools(self, names: list[str]) -> list[dict]:
        return [self._registry[n] for n in names if n in self._registry]

    def opinion_tool(self, choices: list[str]) -> list[dict]:
        """FormOpinion, offering only these stances."""
        tool = copy.deepcopy(self._registry["FormOpinion"])
        tool["input_schema"]["properties"]["candidate"]["enum"] = list(choices)
        return [tool]

    @staticmethod
    def answer_in(result: dict) -> object:
        """What a model put into the one tool it was offered. One that wrote the
        form out in its reply has filled it in, too."""
        used = result.get("tool_use")
        return used.get("input") if used else result.get("text")

    def read(self, result: dict, tool: str) -> dict:
        """What a model put into ``tool``, as far as it can be read."""
        return read_answer(self.answer_in(result), self._registry[tool])

    def _names_of_stances(self) -> dict[str, str]:
        """The prompts call an option by its name, so a model may as well."""
        names = {self.scenario.option_label[s]: s for s in self.scenario.valid_stance_ids}
        for option in self.scenario.config.options:
            data = self.scenario.options_data.get(option.id) or {}
            names |= {name: option.id for name in (option.name, data.get("name")) if name}
        return names

    def system_prompt(self, agent: AgentState) -> str:
        goal = threads.stage_goal(
            agent.definition, self.spec.round if self.spec else 0, self.plan_rounds
        )
        return prompts.system_prompt(
            agent, self.scenario, self.names, goal, self.option_order(agent)
        )

    def _option_orders(self) -> dict[str, list[str]]:
        """Each voice reads the options in an order of its own, and every order
        is used equally often across the cast, so none is first for everybody.
        When it does not come out even, who leads once more is by lot."""
        options = sorted(
            self.scenario.option_ids, key=lambda o: self.model.lot(self.scenario.id, o)
        )
        orders = (
            [list(p) for p in itertools.permutations(options)]
            if len(options) <= _ORDERS_UP_TO
            else [options[n:] + options[:n] for n in range(len(options))]
        )
        # Dealt so that whoever leads changes with every card.
        led_by = [[order for order in orders if order[0] == option] for option in options]
        orders = [order for hand in zip(*led_by, strict=True) for order in hand]
        voices = sorted(
            (
                agent_id_from_name(d.name)
                for rows in self.scenario.agents.values()
                for d in rows
                if d.tier == "voice"
            ),
            key=lambda i: hashlib.sha256(i.encode()).hexdigest(),
        )
        return {voice: orders[n % len(orders)] for n, voice in enumerate(voices)}

    def option_order(self, agent: AgentState) -> list[str]:
        return self._orders.get(agent.agent_id, self.scenario.option_ids)

    def take_down(self, opinion: Opinion, answer: object, choices: list[str]) -> dict:
        """Copy a model's answer onto an opinion, keeping it to what was offered.
        What it left out, or nobody can read, stays as the engine had it. Returns
        the answer as read, or nothing when it names no stance it could take: the
        reasons it gives are then for somewhere else."""
        said = read_answer(answer, self._registry["FormOpinion"], self._called)
        if len(choices) == 1 and isinstance(answer, dict) and answer.get("candidate") is None:
            said["candidate"] = choices[0]  # there was nowhere else to be
        opinion.confidence = said.get("confidence", opinion.confidence)
        opinion.top_issues = said.get("top_issues") or opinion.top_issues
        if said.get("candidate") not in choices:
            return {}
        opinion.candidate = said["candidate"]
        why = typeset(said.get("reasoning") or said.get("reason") or "")
        opinion.reasoning = why or opinion.reasoning
        opinion.dealbreaker = typeset(said.get("dealbreaker", "")) or opinion.dealbreaker
        return said

    # ── Small conveniences ───────────────────────────────────────────────

    def label(self, stance: str) -> str:
        return self.scenario.option_label.get(stance, stance)

    def stance(self, agent: AgentState) -> str:
        return self.mind.stance(agent)

    def town_salience(self, town: str) -> dict[str, float]:
        return self.salience.get(town, {})

    def note_issue(self, town: str, issue: str, weight: float) -> None:
        bucket = self._came_up.setdefault(town, {})
        bucket[issue] = bucket.get(issue, 0.0) + weight

    def note_text(self, town: str, text: str, weight: float) -> None:
        issue = self.model.match_issue(text)
        if issue:
            self.note_issue(town, issue, weight)

    def settle_salience(self, town: str) -> None:
        """What the town is talking about shifts a tenth of the way each beat."""
        fresh, old = self._came_up.pop(town, {}), self.salience.get(town, {})
        issues = [i for i in self.model.issue_ids if i in fresh or i in old]
        if not issues:
            return
        talk = sum(fresh.values()) or 1.0
        mixed = {i: 0.9 * old.get(i, 0.0) + 0.1 * fresh.get(i, 0.0) / talk for i in issues}
        total = sum(mixed.values()) or 1.0
        self.salience[town] = {i: v / total for i, v in mixed.items()}

    def trigger(self, influences: list[InfluenceRef], agent: AgentState) -> OpinionTrigger:
        """What prompted a read-out: the first cause it cites."""
        first = influences[0] if influences else None
        if first is None or first.kind in ("persona", "seed", "event"):
            return OpinionTrigger(kind="reflection")
        ref = first.ref.split(":", 1)[1]
        if first.kind == "conversation":
            record = next((c for c in agent.conversations if c.id == ref), None)
            partners = [a for a in (record.agents if record else []) if a != agent.agent_id]
            # Whoever is cited comes first: a name and a reason belong together.
            partners.sort(key=lambda a: a != first.agent_id)
            return OpinionTrigger(kind="conversation", conversation_id=ref, partner_ids=partners)
        if first.kind == "news":
            item = self.scenario.news_by_id.get(ref)
            return OpinionTrigger(
                kind="news", news_id=ref, headline=item.headline if item else first.note
            )
        if first.kind == "gossip":
            partners = [first.agent_id] if first.agent_id else []
            return OpinionTrigger(kind="gossip", conversation_id=ref, partner_ids=partners)
        return OpinionTrigger(kind="god_view")
