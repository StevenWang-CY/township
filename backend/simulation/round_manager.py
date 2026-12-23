"""
One town's beat: people take their places, talk, hear the news, say where
they stand, vote.

``RoundManager`` plays a beat of the run's plan (the scenario's quick
``round_plan`` or the expanded campaign calendar), its phases in order, and
waits after each so that every town can be kept at the same one. The phases
themselves live beside it: meetings and their conversations in
``encounters.py`` and ``talk.py``, read-outs in ``opinions.py``, headlines in
``news.py``, ballots in ``polls.py``. All content comes from the scenario.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from datetime import date

from backend.core.event_bus import EventBus
from backend.core.scenario import RoundSpec, Scenario
from backend.core.types import (
    AgentMovedEvent,
    AgentState,
    CivicAgentState,
    RoundEndedEvent,
    RoundStartedEvent,
    TownSummary,
    WorldClockTickEvent,
)
from backend.core.wire import town_summary_to_wire

from . import constants as C
from . import tally, threads, ties, whereabouts
from .context import Context
from .encounters import Town
from .news import News
from .opinions import Opinions
from .polls import Polls
from .talk import TalkStage

logger = logging.getLogger(__name__)


class RoundManager:
    """Runs the beats of a single town."""

    def __init__(self, anthropic_client, event_bus: EventBus, scenario: Scenario) -> None:
        self.ctx = Context(anthropic_client, event_bus, scenario)
        self.scenario = scenario
        self.event_bus = event_bus
        self.opinions = Opinions(self.ctx)
        self.news = News(self.ctx)
        self.polls = Polls(self.ctx)
        self.stage = TalkStage(self.ctx)
        # Set by the orchestrator: "quick" | "campaign" (stamped on round_started).
        self.preset: str | None = None
        # The district count, set after the results beat so that every town
        # wakes up to the same winner.
        self.district_election: dict | None = None

    def town_summary(
        self, town: str, agents: list[AgentState], conversations: int, rounds: int
    ) -> TownSummary:
        return tally.town_summary(self.ctx, town, agents, conversations, rounds)

    # ── Time ─────────────────────────────────────────────────────────────

    def _progress(self, spec: RoundSpec) -> float | None:
        """How far through the campaign this beat is, from its authored start to
        the vote. Trimming a run never shifts it. None without a calendar."""
        campaign = self.scenario.campaign
        if spec.day is None or campaign is None:
            return None
        start = date.fromisoformat(campaign.start_date)
        span = (date.fromisoformat(campaign.election_date) - start).days
        return min(1.0, max(0.0, (spec.day - 1) / span)) if span > 0 else 1.0

    def _begin(self, spec: RoundSpec) -> None:
        progress = self._progress(spec)
        reach = C.ATTENTION_CEILING - C.ATTENTION_FLOOR
        self.ctx.spec = spec
        self.ctx.model.attention = 1.0 if progress is None else C.ATTENTION_FLOOR + reach * progress
        self._days_left = 1.0 if progress is None else 1.0 - progress

    def catch_up(self, town: str, played: list[RoundSpec]) -> None:
        """Bring a fresh manager to where a resumed run left off: the headlines
        this town has had, and what the campaign has already changed."""
        for spec in played:
            self.ctx.mind.landed.update(n for n in spec.news_ids if self._reaches(town, n))
            self._shift_alignment(town, spec)

    def _reaches(self, town: str, news_id: str) -> bool:
        item = self.scenario.news_by_id.get(news_id)
        return item is not None and (not item.towns or town in item.towns)

    def _what_is_in_the_news(self, town: str, round_num: int, plan: list[RoundSpec]) -> set[str]:
        """The issues of this town's latest headlines, by the plan alone."""
        recent = range(round_num - C.IN_THE_NEWS_BEATS, round_num + 1)
        return {
            effect.issue
            for spec in plan
            if spec.round in recent
            for news_id in spec.news_ids
            if news_id in self.ctx.mind.landed and self._reaches(town, news_id)
            for effect in self.scenario.news_by_id[news_id].effects
        }

    # ── One beat ─────────────────────────────────────────────────────────

    async def run_town_round(self, *args, **kwargs) -> int:
        """``play`` a beat in one go, for a town on its own. Returns the
        cumulative conversation count."""
        return [talks async for talks in self.play(*args, **kwargs)][-1]

    async def play(
        self,
        town: str,
        agent_states: list[AgentState],
        spec: RoundSpec,
        total_rounds: int,
        total_conversations: int = 0,
        present: list[AgentState] | None = None,
        plan: list[RoundSpec] | None = None,
    ) -> AsyncIterator[int]:
        """Play one declared round a step at a time: everyone takes their
        places, then each phase, then the hour is over. After every step it
        yields the cumulative conversation count, and waits until it is asked
        for the next.

        ``present`` is who is physically in this town for the beat (the
        orchestrator's presence table: residents minus commuters, plus
        visitors). Conversations and headlines use it; seeds, opinions,
        ballots, results and the summary always use the town's residents.
        """
        here = present if present is not None else agent_states
        plan = plan or self.scenario.config.round_plan
        self._begin(spec)
        hour, minute = spec.clock_tuple()
        publish = self.event_bus.publish
        await publish(
            RoundStartedEvent(
                round=spec.round,
                town=town,
                total_rounds=total_rounds,
                day=spec.day,
                date=spec.date,
                weekday=spec.weekday,
                beat=spec.beat,
                label=spec.label,
                preset=self.preset,
            )
        )
        await publish(
            WorldClockTickEvent(hour=hour, minute=minute, town=town, day=spec.day, date=spec.date)
        )
        await self._take_places(town, here, spec)
        if missed := self._missed_the_start(agent_states, spec, plan):
            await self.opinions.seed_all(missed, spec.round)
        if spec.event:
            self._event_lands(town, agent_states, spec)
        yield total_conversations

        voted: list[str] = []
        stood_by: dict[str, str | None] = {}
        for phase in spec.phases:
            if phase == "seed":
                await self.opinions.seed_all(agent_states, spec.round)
            elif phase == "news":
                items = [
                    self.scenario.news_by_id[n] for n in spec.news_ids if self._reaches(town, n)
                ]
                await self.news.run(town, here, items, spec.round)
            elif phase == "converse":
                total_conversations += await self.converse(town, here, spec, plan)
            elif phase in ("opinion", "reflect"):
                await self.opinions.read_all(
                    agent_states, spec.round, self._days_left, reflect=phase == "reflect"
                )
            elif phase in ("decide", "vote"):
                beat = spec.beat if phase == "vote" else None
                went, watched = await self.polls.beat(town, agent_states, spec.round, beat)
                voted.extend(went)
                stood_by.update(watched)
            elif phase == "results":
                await self.polls.announce(town, agent_states, spec)
            elif phase == "aftermath":
                election = self.district_election or tally.election(self.scenario, agent_states)
                await self.news.morning_after(town, agent_states, election, spec.round, spec.day)
            yield total_conversations

        self._end_of_beat(town, agent_states, spec)
        summary = self.town_summary(town, agent_states, total_conversations, spec.round + 1)
        await publish(
            RoundEndedEvent(
                round=spec.round,
                town=town,
                decided_agent_ids=voted,
                would_have_chosen=stood_by,
                summary=[town_summary_to_wire(summary)],
            )
        )
        yield total_conversations

    @staticmethod
    def _missed_the_start(
        agents: list[AgentState], spec: RoundSpec, plan: list[RoundSpec]
    ) -> list[AgentState]:
        """Whoever could not be reached when everyone was asked where they
        start. They start now."""
        asked = any("seed" in s.phases and s.round < spec.round for s in plan)
        return [a for a in agents if a.current_opinion is None] if asked else []

    async def converse(
        self, town: str, here: list[AgentState], spec: RoundSpec, plan: list[RoundSpec]
    ) -> int:
        """Whoever is standing near whom, and has a reason, talks."""
        ctx = self.ctx
        ctx.mind.in_the_news = self._what_is_in_the_news(town, spec.round, plan)
        for agent in here:
            if agent.definition.tier == "voice":
                threads.errands_due(agent, spec.round, ctx.plan_rounds, ctx.directory, ctx.mind)
        meetings = Town(ctx.mind, town, ctx.towns[town], spec.round, here).encounters()
        return await self.stage.play_all(meetings, town, spec.round, spec, around=here)

    # ── Places ───────────────────────────────────────────────────────────

    async def _take_places(self, town: str, here: list[AgentState], spec: RoundSpec) -> None:
        """Everyone goes where this hour of their day has them, or to whatever
        is on. Visitors were placed when they arrived."""
        for agent in sorted(here, key=lambda a: a.agent_id):
            if agent.state == CivicAgentState.ERROR:
                continue
            spot = whereabouts.spot_for(agent, town, self.ctx.towns, spec, self.scenario.id)
            if spot is None or spot["name"] == agent.current_location:
                continue
            came_from, agent.current_location = agent.current_location, spot["name"]
            await self.event_bus.publish(
                AgentMovedEvent(
                    agent_id=agent.agent_id,
                    agent_name=agent.definition.name,
                    town=town,
                    home_town=agent.definition.town,
                    from_location=came_from,
                    to_location=spot["name"],
                    x=spot.get("x"),
                    y=spot.get("y"),
                )
            )

    # ── What the campaign does by itself ─────────────────────────────────

    def _event_lands(self, town: str, agents: list[AgentState], spec: RoundSpec) -> None:
        """Authored campaign events push the ledger directly."""
        event = spec.event or {}
        effect = event.get("effect") or {}
        kind, towns = effect.get("kind"), effect.get("towns") or []
        if not kind or (towns and town not in towns):
            return
        self._shift_alignment(town, spec)
        if kind not in ("confidence", "undecided_nudge"):
            return
        model = self.ctx.model
        ref = f"event:{spec.day or spec.round}-{event.get('kind', 'event')}"
        rng = self.ctx.rng(ref, town, spec.round)
        for agent in sorted(agents, key=lambda a: a.agent_id):
            if agent.beliefs is None or agent.ballot is not None:
                continue
            r = model.readout(agent.beliefs)
            decided = r.stance != self.scenario.undecided_id
            # A shared moment firms up people who have decided; a canvasser at
            # the door reaches the ones who have not.
            if kind == "confidence" and decided:
                delta = float(effect["delta"]) / 100.0
            elif kind == "undecided_nudge" and not decided and rng.random() < 0.6:
                delta = float(effect["delta"])
            else:
                continue
            model.apply_event(agent, r.top, delta, spec.round, ref, note=event.get("label", ""))

    def _shift_alignment(self, town: str, spec: RoundSpec) -> None:
        """An option changes where it stands on an issue, for good."""
        effect = (spec.event or {}).get("effect") or {}
        stands = self.ctx.model.alignment.get(effect.get("option") or "", {})
        issue, towns = effect.get("issue"), effect.get("towns") or []
        if (
            effect.get("kind") != "alignment"
            or issue not in stands
            or (towns and town not in towns)
        ):
            return
        stands[issue] = max(-1.0, min(1.0, stands[issue] + float(effect.get("delta", 0.0))))

    def _end_of_beat(self, town: str, agents: list[AgentState], spec: RoundSpec) -> None:
        """Time passes: pushes ease, what was only heard fades, questions left
        open come due."""
        ctx = self.ctx
        ctx.settle_salience(town)
        for agent in sorted(agents, key=lambda a: a.agent_id):
            if agent.beliefs is None or agent.ballot is not None:
                continue
            ctx.model.end_of_beat(agent.beliefs)
            ctx.mind.fade(agent)
            ties.ease_strain(agent)
            threads.end_of_beat(ctx.mind, agent, spec.round, lambda i: ctx.names.get(i, "someone"))
