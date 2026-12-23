"""
The run: every town, beat by beat, side by side.

``SimulationOrchestrator`` owns the residents and the run's life cycle. It
walks the plan, lets every town play a beat at once, a step at a time, and
waits for all of them at every step, so nobody is ever a day ahead of the town
they are visiting, or asked where they stand while they are still talking
there. Which beats a run plays is settled in ``beat_plan.py``; what a beat is
made of lives in ``round_manager.py``; who is in which town in
``presence.py``; what is written down in ``run_record.py``.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from pathlib import Path

from ..core.agent_loader import agent_id_from_name
from ..core.event_bus import EventBus
from ..core.scenario import RoundSpec, Scenario
from ..core.types import (
    AgentState,
    CivicAgentState,
    DistrictSummary,
    ElectionResultEvent,
    NewsReaction,
    SimulationEndedEvent,
    SimulationStartedEvent,
    TownSummary,
    WeatherChangedEvent,
)
from ..core.wire import agent_state_to_wire, district_summary_to_wire
from . import constants as C
from . import district, run_record, tally, whereabouts
from .admission import OneAtATime
from .beat_plan import BeatPlan
from .budget import BudgetGuard
from .control import RunControl, hearing_time, where_it_is
from .gods_view import GodsView
from .presence import Presence
from .recap import generate_recap
from .replay import Recording
from .round_manager import RoundManager

logger = logging.getLogger(__name__)

_TOKEN_KEYS = (
    "total_input_tokens",
    "total_output_tokens",
    "total_cache_read_tokens",
    "total_cache_write_tokens",
)


class SimulationOrchestrator(OneAtATime):
    """Runs simulations across all towns in parallel."""

    def __init__(self, anthropic_client, event_bus: EventBus, scenario: Scenario) -> None:
        super().__init__()
        self.client = anthropic_client
        self.event_bus = event_bus
        # All content comes from the scenario package.
        self.scenario = scenario
        self.agent_definitions = scenario.agents

        self.agent_states: dict[str, list[AgentState]] = {}
        self.town_summaries: dict[str, TownSummary] = {}
        self.district_summary: DistrictSummary | None = None
        self.current_round = 0
        self.total_rounds = scenario.total_rounds

        # ── The run ──
        self.control = RunControl()
        self.preset: str = "quick"
        # The beats this run plays, and the whole plan they are cut from.
        self.plan: list[RoundSpec] = []
        self._full_plan: list[RoundSpec] = []
        self._beat_plan: BeatPlan | None = None
        # How many of them this process has played.
        self._beats_played = 0
        self.calendar: dict = {}
        self.budget: BudgetGuard | None = None
        self.stopped_reason: str | None = None
        self.stopped_at: dict | None = None
        self.record = run_record.RunRecord(scenario)
        # The least a beat lasts at 1x (the API sets a few seconds so a live
        # viewer can follow; headless runs leave it at 0).
        self.beat_pause_s = float(os.environ.get("TOWNSHIP_BEAT_PAUSE_S", "0") or 0)
        self._weather: str | None = None
        # The towns this run is of.
        self._playing: list[str] = list(scenario.agents)
        # Restored from a checkpoint: salience, talks and rounds per town.
        self._carried: dict = {}
        # A recording that is being shown, and how many What ifs the residents
        # have had put to them.
        self.recording: Recording | None = None
        self._what_ifs = 0

        # Set once a simulation has been written down.
        self.last_recap: str | None = None
        self.last_run_dir: Path | None = None
        self._run_usage_baseline: dict = {}
        self._last_run_events: list = []
        self._recording_token: str | None = None

        self._init_agent_states()
        logger.info(
            "Orchestrator ready (scenario=%s): %d residents across %d towns",
            scenario.id,
            sum(len(v) for v in self.agent_states.values()),
            len(self.agent_states),
        )

    def _init_agent_states(self) -> None:
        """Everyone as their persona has them, where the first beat finds them."""
        first = self.plan[0] if self.plan else None
        clock = first.clock_tuple() if first else None
        self.agent_states = {}
        for town, definitions in self.agent_definitions.items():
            landmarks = self.scenario.towns[town]["landmarks"]
            people = []
            for definition in definitions:
                agent = AgentState(
                    agent_id=agent_id_from_name(definition.name),
                    definition=definition,
                    current_location=landmarks[0]["name"],
                )
                where = whereabouts.place_of(
                    agent, clock, first.weekday if first else None, self.scenario.towns
                )
                if (
                    where
                    and where[0] == town
                    and whereabouts.landmark(self.scenario.towns[town], where[1])
                ):
                    agent.current_location = where[1]
                people.append(agent)
            self.agent_states[town] = people

    def get_all_agent_states(self) -> dict[str, list[AgentState]]:
        """Return all agent states grouped by town."""
        return self.agent_states

    def get_agent_state(self, agent_id: str) -> AgentState | None:
        """Find an agent state by ID across all towns."""
        return next(
            (a for people in self.agent_states.values() for a in people if a.agent_id == agent_id),
            None,
        )

    # ── Status ───────────────────────────────────────────────────────────

    @property
    def is_playing(self) -> bool:
        """Whether a run or a recording is on, and answers the transport."""
        return self.is_running or self.recording is not None

    def status_dict(self) -> dict:
        """Campaign-aware status the API merges into /api/simulation/status.
        While a recording is on, it says where that is."""
        provider_status = self._provider_status()
        shown = ("day", "date", "weekday", "beat", "label", "total_days", "progress")
        status = {
            "preset": self.preset,
            "run_id": self.record.run_id,
            **{key: self.calendar.get(key) for key in shown},
            "paused": self.control.paused or bool(provider_status.get("paused")),
            "paused_reason": self.control.paused_reason or provider_status.get("paused_reason"),
            "speed": self.control.speed,
            "budget": self.budget.snapshot(self._usual_beat()) if self.budget else None,
            "stopped_reason": self.stopped_reason,
            "stopped_at": self.stopped_at,
        }
        if self.recording is not None:
            nothing = dict.fromkeys((*shown, "budget", "stopped_reason", "stopped_at"))
            status |= nothing | self.recording.status()
        return status

    def _provider_status(self) -> dict:
        """What the provider says about itself, for those that say anything."""
        status_fn = getattr(self.client, "status", None)
        if not callable(status_fn):
            return {}
        try:
            return dict(status_fn() or {})
        except Exception:  # pragma: no cover (a provider's status must never break ours)
            return {}

    def _update_calendar(self, spec: RoundSpec) -> None:
        self.calendar = where_it_is(
            spec.model_dump(), run_record.plan_wire(self.plan), len(self.plan)
        )

    def planned_calls(self, spec: RoundSpec, towns: list[str]) -> float:
        """Roughly how many model calls a beat will make. Neighbors make none."""
        voices = sum(
            a.definition.tier == "voice" for town in towns for a in self.agent_states.get(town, [])
        )
        each = {
            "converse": C.CALLS_PER_VOICE_TALKING,
            "news": len(spec.news_ids),
            **dict.fromkeys(("seed", "opinion", "reflect", "aftermath"), 1),
        }
        return voices * sum(each.get(phase, 0) for phase in spec.phases)

    def _usual_beat(self) -> float:
        """Model calls in an average beat of this run."""
        calls = [self.planned_calls(spec, self._playing) for spec in self.plan]
        return sum(calls) / len(calls) if calls else 0.0

    # ── A run's beginning and end ────────────────────────────────────────

    def _begin_run(self, plan: BeatPlan, resume: dict | None = None) -> None:
        """Reset every run-owned mutable value and begin a complete capture."""
        states = run_record.restore_states(resume, self.scenario, logger) if resume else None
        self._beat_plan, self._beats_played = plan, 0
        self.preset, self.plan, self._full_plan = plan.preset, plan.beats, plan.whole
        if resume:
            self.agent_states = states
            self.record.continues(resume, self.plan)
            self._carried = dict(resume.get("engine") or {})
        else:
            self._init_agent_states()
            self.record.begin()
            self._carried = {}
        self._weather = self._carried.get("weather")
        self.town_summaries = {}
        self.district_summary = None
        self.current_round = 0
        self.total_rounds = len(self.plan)
        self.stopped_reason = None
        self.stopped_at = None
        self.calendar = {}
        for spec in plan.played[-1:]:  # where a run that is picked up had got to
            self.current_round = spec.round
            self._update_calendar(spec)
        self._what_ifs = 0
        self._run_usage_baseline = dict(self.client.get_usage_report())
        self._last_run_events = []
        if self._recording_token is not None:  # pragma: no cover - defensive
            self.event_bus.stop_recording(self._recording_token)
        self._recording_token = self.event_bus.start_recording()

    def _stop_run_recording(self) -> list:
        if self._recording_token is None:
            return list(self._last_run_events)
        token, self._recording_token = self._recording_token, None
        self._last_run_events = self.event_bus.stop_recording(token)
        return list(self._last_run_events)

    def _run_usage_report(self) -> dict:
        """This run's usage alone, from its beginning, whoever played the first
        part of it. The provider keeps its lifetime totals."""
        now, before = dict(self.client.get_usage_report()), self._run_usage_baseline

        def used(key: str) -> float:
            here = max(0.0, float(now.get(key, 0) or 0) - float(before.get(key, 0) or 0))
            return here + float(self.record.spent.get(key, 0) or 0)

        report = {
            key: now.get(key, before.get(key, "unknown")) for key in ("provider", "default_model")
        }
        report.update({key: int(used(key)) for key in _TOKEN_KEYS})
        report["total_tokens"] = sum(report[key] for key in _TOKEN_KEYS)
        report["total_cost"] = round(used("total_cost"), 4)
        report["total_calls"] = int(used("total_calls"))
        return report

    async def _publish_run_started(self) -> None:
        roster = [
            agent_state_to_wire(a, self.scenario)
            for people in self._cast().values()
            for a in people
        ]
        await self.event_bus.publish(
            SimulationStartedEvent(
                agents=roster,
                towns=list(self._cast()),
                preset=self.preset,
                plan=run_record.plan_wire(self.plan),
                run_id=self.record.run_id,
                resumed_from_day=self.record.resumed_from_day,
            )
        )

    async def _publish_run_ended(self) -> None:
        summary = district_summary_to_wire(self.district_summary, self.scenario)
        if self.stopped_reason:
            summary |= {"stopped_reason": self.stopped_reason, "stopped_at": self.stopped_at}
        await self.event_bus.publish(SimulationEndedEvent(summary=summary))

    # ── Running ──────────────────────────────────────────────────────────

    async def run_full_simulation(
        self,
        num_rounds: int | None = None,
        *,
        preset: str = "quick",
        days: int | None = None,
        until_election: bool = False,
        speed: float = 1.0,
        budget_usd: float | None = None,
        resume: dict | None = None,
        _operation_token: str | None = None,
    ) -> DistrictSummary:
        """Run every town.

        ``preset`` picks the manifest's quick plan or the campaign calendar;
        ``days``/``until_election`` trim the calendar; ``speed`` scales the
        pause between beats; ``budget_usd`` arms the guard for paid providers;
        ``resume`` is a loaded checkpoint (see ``load_checkpoint``), and brings
        its own ``preset``, ``days`` and ``until_election``.
        """
        token = self._claim("simulation", _operation_token)
        try:
            if resume:
                plan = BeatPlan.go_on(self.scenario, resume, num_rounds)
            else:
                plan = BeatPlan.choose(
                    self.scenario,
                    preset,
                    days=days,
                    until_election=until_election,
                    rounds=num_rounds,
                )
            await self._run(None, plan, speed, budget_usd, resume)
            return self.district_summary
        finally:
            self._stop_run_recording()
            self.release_operation(token)

    async def run_single_town(
        self,
        town: str,
        num_rounds: int | None = None,
        *,
        preset: str = "quick",
        days: int | None = None,
        until_election: bool = False,
        speed: float = 1.0,
        budget_usd: float | None = None,
        _operation_token: str | None = None,
    ) -> TownSummary:
        """Run one town on its own: nobody leaves it, nobody comes to visit."""
        if town not in self.agent_definitions:
            raise ValueError(f"Unknown town: {town}. Available: {list(self.agent_definitions)}")
        token = self._claim("simulation", _operation_token)
        try:
            plan = BeatPlan.choose(
                self.scenario, preset, days=days, until_election=until_election, rounds=num_rounds
            )
            await self._run([town], plan, speed, budget_usd, None)
            return self.town_summaries[town]
        finally:
            self._stop_run_recording()
            self.release_operation(token)

    async def _run(
        self,
        towns: list[str] | None,
        plan: BeatPlan,
        speed: float,
        budget_usd: float | None,
        resume: dict | None,
    ) -> None:
        self._begin_run(plan, resume)
        self._playing = list(self.agent_states) if towns is None else towns
        self.control.clear()
        self.control.set_speed(speed)
        self.budget = BudgetGuard(budget_usd, self.client)
        logger.info("Starting: %d beats across %d towns", len(plan.left), len(self._playing))
        try:
            if resume:
                await self.event_bus.recall(self.record.earlier)
            await self._publish_run_started()
            self.town_summaries = await self._play_beats()
            self.district_summary = district.summarize(
                self.scenario,
                self.town_summaries,
                self.agent_states,
                self._run_usage_report()["total_cost"],
            )
            # Stopped before its first beat, it has left nothing to write down.
            written_up = bool(self._beats_played or not plan.left)
            if written_up:
                self.record.take_back_the_ending()
            await self._publish_run_ended()
            events = self._stop_run_recording()
            if written_up:
                await self._finalize_run(events)
        finally:
            self.control.clear()

    def _cast(self) -> dict[str, list[AgentState]]:
        """The residents of the towns this run is of."""
        return {town: self.agent_states[town] for town in self._playing}

    def _managers(self) -> dict[str, RoundManager]:
        """One manager per town, brought up to where a resumed run left off."""
        count, managers = self.record.count_already_in(), {}
        for town in self._playing:
            manager = RoundManager(self.client, self.event_bus, self.scenario)
            manager.preset = self.preset
            manager.ctx.plan_rounds = len(self._full_plan)
            manager.ctx.weather = self._weather
            manager.ctx.salience = {town: dict((self._carried.get("salience") or {}).get(town, {}))}
            manager.district_election = count
            manager.catch_up(town, self._beat_plan.played)
            managers[town] = manager
        return managers

    async def _play_beats(self) -> dict[str, TownSummary]:
        managers = self._managers()
        presence = self._presence_for(managers)
        talks = {t: self._talks_so_far(t) for t in self._playing}
        done = {t: int((self._carried.get("rounds") or {}).get(t, 0)) for t in self._playing}
        left, last, began = self._beat_plan.left, None, 0.0

        for n, spec in enumerate(left):
            if last is not None:
                await self.control.rest(spec.day, self._beat_length(last), began)
            await self.control.wait()
            if not self._goes_on(spec):
                if last is not None and last.day == spec.day:
                    self._close_the_day(last, managers, talks, done)
                break
            began = time.monotonic()
            await self._play_beat(spec, managers, presence, talks, done)
            self._beats_played, last = n + 1, spec
            if n + 1 == len(left) or left[n + 1].day != spec.day:
                self._close_the_day(spec, managers, talks, done)

        return {
            town: managers[town].town_summary(
                town, self.agent_states[town], talks[town], done[town]
            )
            for town in self._playing
        }

    async def _play_beat(
        self,
        spec: RoundSpec,
        managers: dict[str, RoundManager],
        presence: Presence,
        talks: dict[str, int],
        done: dict[str, int],
    ) -> None:
        """One beat, in every town at once. A visitor is asked where they stand
        by the town they live in, so every town finishes a step before any
        goes on to the next: when the read-outs begin, the last talk of the
        hour is over everywhere."""
        self.control.begin_beat(spec.day)
        self.current_round = spec.round
        self._update_calendar(spec)
        await self._change_weather(spec, managers)
        self._back_on_their_feet()
        here, moves = presence.settle(spec, self._cast(), self._full_plan)
        for move in moves:
            await self.event_bus.publish(move)
        under_way = {
            town: managers[town].play(
                town=town,
                agent_states=self.agent_states[town],
                spec=spec,
                total_rounds=len(self.plan),
                total_conversations=talks[town],
                present=here[town],
                plan=self._full_plan,
            )
            for town in self._playing
        }
        while under_way:
            steps = await asyncio.gather(
                *[anext(beat, None) for beat in under_way.values()], return_exceptions=True
            )
            for town, so_far in zip(list(under_way), steps, strict=True):
                if isinstance(so_far, BaseException):
                    logger.error("%s fell over in round %d", town, spec.round, exc_info=so_far)
                    for agent in self.agent_states[town]:
                        agent.state = CivicAgentState.ERROR
                    del under_way[town]
                elif so_far is None:
                    done[town] += 1
                    del under_way[town]
                else:
                    talks[town] = so_far
        if "results" in spec.phases:
            await self._announce_the_district(spec, managers)

    def _back_on_their_feet(self) -> None:
        """A call that failed cost somebody the rest of that hour, and no more."""
        for people in self._cast().values():
            for agent in people:
                if agent.state == CivicAgentState.ERROR:
                    agent.state = CivicAgentState.IDLE

    def _talks_so_far(self, town: str) -> int:
        """How many conversations a town has had. Checkpoints older than the
        count still have what every resident remembers of them."""
        counted = (self._carried.get("talks") or {}).get(town)
        if counted is not None:
            return int(counted)
        return len({c.id for a in self.agent_states[town] for c in a.conversations if c.id})

    def _presence_for(self, managers: dict[str, RoundManager]) -> Presence:
        ctx = next(iter(managers.values())).ctx
        return Presence(self.scenario, ctx.directory, ctx.mind)

    async def _change_weather(self, spec: RoundSpec, managers: dict[str, RoundManager]) -> None:
        weather = spec.weather
        if weather is None and self.preset == "quick":
            schedule = self.scenario.config.weather_schedule
            weather = schedule[spec.round] if spec.round < len(schedule) else None
        if weather is None:
            return
        self._weather = weather
        for manager in managers.values():
            manager.ctx.weather = weather
        await self.event_bus.publish(WeatherChangedEvent(weather=weather, town=None))

    async def _announce_the_district(
        self, spec: RoundSpec, managers: dict[str, RoundManager]
    ) -> None:
        """The district's count follows the towns' own, and every town wakes up
        to the same winner."""
        per_town = {
            town: tally.election(self.scenario, self.agent_states[town]) for town in self._playing
        }
        count = district.election_of(per_town)
        for manager in managers.values():
            manager.district_election = count
        await self.event_bus.publish(
            ElectionResultEvent(
                town=None,
                per_town=per_town,
                district=count,
                round=spec.round,
                day=spec.day,
                date=spec.date,
            )
        )

    def _close_the_day(
        self, spec: RoundSpec, managers: dict[str, RoundManager], talks: dict, done: dict
    ) -> None:
        """A rollup, the events so far, and a checkpoint to resume from. The
        one-day plan has no calendar to be picked up on."""
        if spec.day is None:
            return
        token = self._recording_token
        try:
            self.record.save_day(
                spec,
                list(self.event_bus.get_recording(token)) if token else [],
                self._cast(),
                self._beat_plan,
                engine={
                    "salience": {t: managers[t].ctx.town_salience(t) for t in self._playing},
                    "talks": talks,
                    "rounds": done,
                    "weather": self._weather,
                },
                usage=self._run_usage_report(),
            )
        except Exception as e:  # pragma: no cover (paperwork never fails a run)
            logger.error("Day checkpoint failed: %s", e)

    def _beat_length(self, spec: RoundSpec) -> float:
        """How long the beat just played lasts for somebody watching live: long
        enough to hear its longest conversation through. Nobody watches a
        headless run."""
        if self.beat_pause_s <= 0:
            return 0.0
        talks = {
            c.id: c
            for people in self._cast().values()
            for a in people
            for c in a.conversations[-1:]
            if c.round_number == spec.round
        }
        return max([self.beat_pause_s, *(hearing_time(c.dialogue) for c in talks.values())])

    def _goes_on(self, spec: RoundSpec) -> bool:
        """Whether the run plays this beat too, or stops before it."""
        planned = self.planned_calls(spec, self._playing)
        needs_owner = self._provider_status().get("needs_owner")
        if self.control.stopping:
            self.stopped_reason = "stopped"
        elif needs_owner and self._beats_played:
            # Tried for a beat. Every written resident would be silent from here on.
            self.stopped_reason = "signed_out"
            logger.error("Stopping before round %s: %s", spec.round, needs_owner)
        elif self.budget.should_stop(planned):
            self.stopped_reason = "budget"
            logger.warning(
                "Budget guard: stopping before round %s (spent $%.2f of $%.2f, it takes about $%.2f)",
                spec.round,
                self.budget.spent,
                self.budget.limit or 0.0,
                self.budget.estimate(planned),
            )
        else:
            return True
        if self.calendar:
            self.stopped_at = {
                "day": self.calendar["day"],
                "beat": self.calendar["beat"],
                "round": self.current_round,
            }
        return False

    # ── Writing it down ──────────────────────────────────────────────────

    def _serialized_events(self, events: list | None = None) -> list[dict]:
        """One explicit run capture (never the global diagnostic tail)."""
        return run_record.serialize(self._last_run_events if events is None else events)

    async def save_cache(self, filepath: str | None = None) -> None:
        """Save the last run as one replayable file."""
        path = self.record.save_cache(
            filepath, self._last_run_events, self.district_summary, self._run_usage_report()
        )
        logger.info("Saved the run to %s", path)

    async def _finalize_run(self, events: list) -> None:
        """Write the recap and persist the run. Strictly best-effort: a
        finished simulation is never failed by its own paperwork."""
        recap: str | None = None
        try:
            recap = await generate_recap(
                self.scenario, self.district_summary, self.record.all_events(events), self.client
            )
            recap = run_record.with_notice(recap, self.scenario)
        except Exception as e:
            logger.error("Recap generation failed: %s", e)
        # Never pair an older recap or run id with the new results if either
        # best-effort step below fails.
        self.last_recap, self.last_run_dir = recap, None
        try:
            await self.save_cache()
        except Exception as e:
            logger.error("Simulation cache persistence failed: %s", e)
        try:
            self.last_run_dir = self.record.save_run(
                recap,
                events,
                self.district_summary,
                self._run_usage_report(),
                self.plan,
                preset=self.preset,
                stopped_reason=self.stopped_reason,
                stopped_at=self.stopped_at,
            )
            logger.info("Persisted run to %s", self.last_run_dir)
        except Exception as e:
            logger.error("Run persistence failed: %s", e)

    @staticmethod
    def load_checkpoint(run_dir: Path) -> dict:
        """The latest day checkpoint of a persisted run, plus its events so far."""
        return run_record.load_checkpoint(run_dir)

    # ── A recording ──────────────────────────────────────────────────────

    async def play_recording(
        self, path: str | Path, speed: float = 1.0, *, _operation_token: str | None = None
    ) -> None:
        """Show a recorded run to whoever is watching."""
        token = self._claim("replay", _operation_token)
        try:
            self.recording = Recording.load(self.event_bus, path, self.control)
            self.control.clear()
            self.control.set_speed(speed)
            await self.recording.play()
        finally:
            self.recording = None
            self.control.clear()
            self.release_operation(token)

    async def make_way(self) -> None:
        """A recording is only a show. It ends when there is something to do."""
        if self.recording is not None:
            self.control.stop()
        while self.recording is not None:
            await asyncio.sleep(0.01)

    # ── God's View ───────────────────────────────────────────────────────

    async def inject_god_view(
        self, description: str, *, _operation_token: str | None = None
    ) -> list[NewsReaction]:
        """Put a development to every resident and collect what they make of it."""
        token = self._claim("god_view", _operation_token)
        try:
            return await self._inject_god_view(description)
        finally:
            if _operation_token is None:
                self.release_operation(token)

    async def _inject_god_view(self, description: str) -> list[NewsReaction]:
        await self.let_everyone_start()
        self._what_ifs += 1
        people = [a for residents in self.agent_states.values() for a in residents]
        return await GodsView(self._as_of_now().ctx).inject(
            description, people, self.current_round, self._what_ifs
        )

    async def let_everyone_start(self) -> None:
        """Nobody has a view to change before the first run. Whoever has none
        yet says where they start, as they would at the beginning of one."""
        new = [
            a
            for residents in self.agent_states.values()
            for a in residents
            if a.current_opinion is None
        ]
        if new:
            await self._as_of_now().opinions.seed_all(new, self.current_round)

    def _as_of_now(self) -> RoundManager:
        """A manager of no town in particular, who knows how far the run has got."""
        manager = RoundManager(self.client, self.event_bus, self.scenario)
        for spec in self._full_plan:
            if spec.round == self.current_round:
                manager.ctx.spec, manager.ctx.plan_rounds = spec, len(self._full_plan)
        return manager
