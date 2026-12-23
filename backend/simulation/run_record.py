"""
The paper trail of one run: the event stream, a rollup for every day, a
checkpoint, and the finished directory under ``runs/``.

A checkpoint holds everything a later process needs to carry on as if it had
never stopped:

* the calendar the run was started with, and the last beat of it that was played;
* the residents, with their ledgers, memories and unfinished business;
* what belongs to no resident: what each town was talking about, how many
  talks and beats it has had, the weather;
* what the run has cost so far.

What was said out loud, the count included, is in the event stream beside it.
Only the latest checkpoint is kept, because nothing reads an older one.
Nothing here runs a simulation, and nothing here may fail one: the
orchestrator logs a broken file and goes on.
"""

from __future__ import annotations

import contextlib
import json
import os
import re
import shutil
import tempfile
import uuid
from datetime import UTC, datetime
from pathlib import Path

from ..core.artifacts import artifact_version_fields
from ..core.scenario import CANONICAL_CORE_NOTICE, RoundSpec, Scenario
from ..core.storage import PROJECT_ROOT as APPLICATION_ROOT
from ..core.storage import load_json, runs_root, save_json_atomic
from ..core.types import AgentState, DistrictSummary, is_private_event
from ..core.wire import district_summary_to_wire
from .beat_plan import BeatPlan
from .tally import opinions

# In a source checkout, core.storage resolves this to the repository. In an
# installed wheel, it deliberately resolves to the launch directory instead
# of a read-only site-packages parent.
DEFAULT_CACHE_PATH = APPLICATION_ROOT / "data" / "simulation_cache.json"

#: How many movers, and how many who stayed put, a day's rollup names.
_NAMED = 5
_STOOD = 3


def serialize(events: list) -> list[dict]:
    """One run's own events as JSON, without anything private to a player."""
    return [
        event.model_dump()
        if hasattr(event, "model_dump")
        else {"type": "unknown", "data": str(event)}
        for event in events
        if not is_private_event(event)
    ]


def plan_wire(plan: list[RoundSpec]) -> list[dict]:
    keys = ("round", "phases", "clock", "day", "date", "weekday", "beat", "label")
    return [spec.model_dump(include=set(keys)) for spec in plan]


def responsible_use(scenario: Scenario) -> dict[str, str]:
    spec = getattr(scenario, "responsible_use", None)
    if spec is None:
        spec = getattr(scenario.config, "responsible_use", None)
    raw = (
        spec.model_dump() if hasattr(spec, "model_dump") else spec if isinstance(spec, dict) else {}
    )
    return {
        "core_notice": str(raw.get("core_notice") or CANONICAL_CORE_NOTICE),
        "residents_notice": str(raw.get("residents_notice") or ""),
        "subjects_notice": str(raw.get("subjects_notice") or ""),
        "outputs_notice": str(raw.get("outputs_notice") or ""),
    }


def with_notice(recap: str, scenario: Scenario) -> str:
    """The recap, with the responsible-use notice under its headline."""
    block = f"> **Responsible-use notice:** {responsible_use(scenario)['core_notice']}"
    if not recap or block in recap:
        return recap
    lines = recap.splitlines()
    # The newspaper headline stays on line one, where run listings look for it.
    if lines and lines[0].startswith("# "):
        lines[1:1] = ["", block]
        if len(lines) == 3 or lines[3] != "":
            lines.insert(3, "")
        return "\n".join(lines)
    return f"{block}\n\n{recap}"


class RunRecord:
    """Where one run is written down. ``begin`` starts a new one; ``continues``
    picks one up from a checkpoint."""

    def __init__(self, scenario: Scenario) -> None:
        self.scenario = scenario
        self.run_id: str | None = None
        self.started_at: datetime | None = None
        self.resumed_from_day: int | None = None
        self.rollups: list[dict] = []
        # What had happened and what had been spent when the run was picked up.
        self.earlier: list[dict] = []
        self.spent: dict = {}

    def begin(self) -> None:
        self.started_at = datetime.now(UTC)
        self.run_id = self.new_id(self.started_at)
        self.resumed_from_day, self.rollups, self.earlier, self.spent = None, [], [], {}

    def continues(self, checkpoint: dict, plan: list[RoundSpec]) -> None:
        self.run_id = checkpoint.get("run_id") or self.run_id
        self.resumed_from_day = checkpoint.get("day")
        self.rollups = list(checkpoint.get("rollups", []))
        self.earlier = _one_beginning(checkpoint.get("events", []), self.run_id, plan)
        self.spent = dict(checkpoint.get("usage") or {})
        try:
            self.started_at = datetime.fromisoformat(checkpoint["started_at"])
        except (KeyError, ValueError):
            self.started_at = datetime.now(UTC)

    def count_already_in(self) -> dict | None:
        """The count everybody has heard, when a run stopped after it."""
        results = (e for e in reversed(self.earlier) if e.get("type") == "election_result")
        return next((e["district"] for e in results if e.get("district")), None)

    def new_id(self, started: datetime) -> str:
        slug = re.sub(r"[^a-z0-9-]+", "-", self.scenario.id.lower()).strip("-") or "scenario"
        # Keep the public id within routes.runs.RUN_ID_RE while making
        # cross-process collisions vanishingly unlikely.
        slug = slug[:60].rstrip("-") or "scenario"
        return f"{started.strftime('%Y%m%d-%H%M%S')}-{slug}-{uuid.uuid4().hex[:8]}"

    def all_events(self, events: list) -> list[dict]:
        """The run from its beginning. That it was picked up on the way is news
        only to whoever is watching it live."""
        rows = serialize(events)
        if self.earlier:
            rows = [row for row in rows if row["type"] != "simulation_started"]
        return [*self.earlier, *rows]

    def _stream(self, events: list[dict], **rest) -> dict:
        """The shape every feed shares, so any of them can be replayed."""
        return {
            **artifact_version_fields(),
            "events": events,
            "responsible_use": responsible_use(self.scenario),
            **rest,
        }

    # ── The end of a day ─────────────────────────────────────────────────

    def save_day(
        self,
        spec: RoundSpec,
        events: list,
        states: dict[str, list[AgentState]],
        plan: BeatPlan,
        *,
        engine: dict,
        usage: dict,
    ) -> None:
        """Write a day down as far as it has got. One cut short is written again
        once it has been finished."""
        everything = self.all_events(events)
        rollup = day_rollup(self.scenario, spec, states, everything)
        rollup["whole"] = plan.ends_the_day(spec)
        self.rollups = [r for r in self.rollups if r.get("day") != spec.day] + [rollup]
        if self.run_id is None:
            return
        folder = runs_root() / self.run_id
        for name in ("days", "checkpoints"):
            (folder / name).mkdir(parents=True, exist_ok=True)
        day = spec.day or 0
        save_json_atomic(folder / "days" / f"{day}.json", rollup)
        save_json_atomic(
            folder / "events.json", self._stream(everything, partial=True), minify=True
        )
        latest = folder / "checkpoints" / f"day-{day}.json"
        save_json_atomic(
            latest,
            {
                **artifact_version_fields(),
                "run_id": self.run_id,
                "scenario_id": self.scenario.id,
                "started_at": (self.started_at or datetime.now(UTC)).isoformat(),
                "towns": list(states),
                **plan.started_with,
                "day": spec.day,
                "round": spec.round,
                "events_count": len(everything),
                "agent_states": {
                    town: [a.model_dump(mode="json") for a in people]
                    for town, people in states.items()
                },
                "engine": engine,
                "usage": usage,
            },
            minify=True,
        )
        for older in _by_day(folder / "checkpoints"):
            if older != latest:
                older.unlink(missing_ok=True)

    # ── The end of the run ───────────────────────────────────────────────

    def take_back_the_ending(self) -> None:
        """A run that was picked up did not end where it stopped. Until it is
        written up again, nobody should read there that it did."""
        for name in ("summary.json", "recap.md"):
            with contextlib.suppress(OSError):
                (runs_root() / str(self.run_id) / name).unlink()

    def save_cache(
        self, path: str | Path | None, events: list, district: DistrictSummary | None, usage: dict
    ) -> Path:
        """The whole run as one replayable file (``TOWNSHIP_CACHE_PATH``
        overrides where it goes)."""
        target = Path(path) if path else default_cache_path()
        save_json_atomic(
            target,
            self._stream(
                self.all_events(events),
                district_summary=district.model_dump() if district else None,
                usage=usage,
            ),
        )
        return target

    def save_run(
        self,
        recap: str | None,
        events: list,
        district: DistrictSummary | None,
        usage: dict,
        plan: list[RoundSpec],
        **facts,
    ) -> Path:
        """Publish one complete run directory: invisible until every file in it
        is written, or finished in place when the days so far live there."""
        started, ended = self.started_at or datetime.now(UTC), datetime.now(UTC)
        run_id = self.run_id or self.new_id(started)
        root = runs_root()
        root.mkdir(parents=True, exist_ok=True)
        folder = root / run_id
        staging = Path(tempfile.mkdtemp(prefix=".township-run-", dir=root))
        try:
            everything = self.all_events(events)
            save_json_atomic(staging / "events.json", self._stream(everything), minify=True)
            summary = {
                **artifact_version_fields(),
                "run_id": run_id,
                "scenario_id": self.scenario.id,
                "scenario_title": self.scenario.title,
                "started_at": started.isoformat(),
                "ended_at": ended.isoformat(),
                "district_summary": district_summary_to_wire(district, self.scenario)
                if district
                else None,
                "usage": usage,
                "responsible_use": responsible_use(self.scenario),
                "counts": {
                    "events": len(everything),
                    "towns": len(district.by_town) if district else 0,
                    "agents": district.total_agents if district else 0,
                    "conversations": district.total_conversations if district else 0,
                },
                "recap_markdown": recap,
                "plan": plan_wire(plan),
                "days": sum(r.get("whole", True) for r in self.rollups),
                **facts,
            }
            save_json_atomic(staging / "summary.json", summary)
            if recap:
                (staging / "recap.md").write_text(recap, encoding="utf-8")
            if self.rollups:
                (staging / "days").mkdir()
                for rollup in self.rollups:
                    save_json_atomic(staging / "days" / f"{rollup.get('day') or 0}.json", rollup)
            if not folder.exists():
                # A sibling rename is atomic on the same filesystem.
                os.rename(staging, folder)
                return folder
            # The summary last: with it the run is on the shelf.
            for item in sorted(staging.iterdir(), key=lambda p: p.name == "summary.json"):
                if item.is_dir():
                    shutil.copytree(item, folder / item.name, dirs_exist_ok=True)
                else:
                    os.replace(item, folder / item.name)
            return folder
        finally:
            shutil.rmtree(staging, ignore_errors=True)


def default_cache_path() -> Path:
    override = os.environ.get("TOWNSHIP_CACHE_PATH")
    if not override:
        return DEFAULT_CACHE_PATH
    path = Path(override).expanduser()
    return path if path.is_absolute() else APPLICATION_ROOT / path


# ── A day in review ────────────────────────────────────────────────────────


def day_rollup(
    scenario: Scenario, spec: RoundSpec, states: dict[str, list[AgentState]], events: list[dict]
) -> dict:
    """What one day came to: the standing count, who changed their mind, whose
    confidence moved most, who heard the other side and stayed, the news."""
    day = spec.day
    beats = [
        n for n, e in enumerate(events) if e.get("type") == "round_started" and e.get("day") == day
    ]
    first = beats[0] if beats else 0
    flips, moved, stood, headlines = [], {}, [], []
    for e in events[first:]:
        if e.get("type") == "opinion_changed":
            old = (e.get("old_opinion") or {}).get("candidate")
            new = (e.get("new_opinion") or {}).get("candidate")
            who = {"agent_id": e["agent_id"], "name": e["agent_name"], "town": e["town"]}
            if old and new and old != new:
                flips.append(
                    {
                        **who,
                        "from": old,
                        "to": new,
                        "round": e.get("round"),
                        "trigger": (e.get("trigger") or {}).get("kind"),
                        "reason": e.get("reason"),
                    }
                )
            elif e.get("held_against"):
                stood.append({**who, "stance": new, "against": e["held_against"]})
            swing = abs(int(e.get("delta_confidence") or 0))
            moved[e["agent_name"]] = moved.get(e["agent_name"], 0) + swing
        elif e.get("type") == "news_injected" and e.get("headline") not in headlines:
            headlines.append(e.get("headline"))
    return {
        "day": day,
        "date": spec.date,
        "weekday": spec.weekday,
        "tallies_by_town": {
            town: {s: n for s, n in opinions(scenario, people).items() if n}
            for town, people in states.items()
        },
        "flips": flips,
        "stood_firm": stood[-_STOOD:],
        "top_movers": [n for n, v in sorted(moved.items(), key=lambda kv: -kv[1]) if v][:_NAMED],
        "headlines": headlines,
        "events_range": [first, len(events)],
        "beats": len(beats),
    }


# ── Picking a run up again ─────────────────────────────────────────────────


def _day_of(path: Path) -> int:
    """Days before the authored start count down from 0: "day--3.json"."""
    return int(path.stem.removeprefix("day-"))


def _by_day(folder: Path) -> list[Path]:
    return sorted(folder.glob("*.json"), key=_day_of)


def load_checkpoint(run_dir: Path) -> dict:
    """Where a persisted run stopped, with its events and rollups up to there,
    and whether it was ever written up."""
    checkpoints = _by_day(run_dir / "checkpoints")
    if not checkpoints:
        raise FileNotFoundError(f"run {run_dir.name} has no checkpoint to pick it up from")
    latest = checkpoints[-1]
    checkpoint = json.loads(latest.read_text(encoding="utf-8"))
    stream = run_dir / "events.json"
    events = json.loads(stream.read_text(encoding="utf-8"))["events"] if stream.is_file() else []
    checkpoint["events"] = events[: int(checkpoint.get("events_count", len(events)))]
    checkpoint["rollups"] = [
        json.loads(path.read_text(encoding="utf-8"))
        for path in _by_day(run_dir / "days")
        if _day_of(path) <= _day_of(latest)
    ]
    # What was written up when it stopped came last, and may have cost a call.
    summary = load_json(run_dir / "summary.json") or {}
    checkpoint["ended"] = bool(summary)
    known = (checkpoint.get("usage") or {}, summary.get("usage") or {})
    checkpoint["usage"] = max(known, key=lambda usage: usage.get("total_calls", 0))
    return checkpoint


def _one_beginning(events: list[dict], run_id: str | None, plan: list[RoundSpec]) -> list[dict]:
    """The first part of a run, as the whole run tells it: it begins once, and
    the plan it announces is the one it went on to follow, however few beats
    the first process was asked for."""
    told: list[dict] = []
    for event in events:
        if event.get("type") == "simulation_started":
            if told:
                continue  # a run picked up before used to begin again here
            event = {**event, "run_id": run_id, "plan": plan_wire(plan)}
        elif event.get("type") == "round_started":
            event = {**event, "total_rounds": len(plan)}
        told.append(event)
    return told


def restore_states(checkpoint: dict, scenario: Scenario, logger) -> dict[str, list[AgentState]]:
    """The residents a checkpoint saved, for exactly the towns its run was of."""
    if checkpoint.get("scenario_id") != scenario.id:
        raise ValueError("checkpoint belongs to a different scenario")
    saved = checkpoint.get("agent_states")
    if not isinstance(saved, dict) or not saved:
        raise ValueError("checkpoint has no agent states")
    towns = checkpoint["towns"] if "towns" in checkpoint else _scope_of(checkpoint)
    if towns is _UNKNOWN:
        # No scope evidence: preserve exactly the stored state keys;
        # guessing one selected town would silently discard residents.
        towns = list(saved)
        logger.warning("Checkpoint has no run scope; retaining all stored towns")
    if (
        not isinstance(towns, list)
        or not towns
        or any(not isinstance(town, str) for town in towns)
        or len(set(towns)) != len(towns)
        or any(town not in saved or town not in scenario.agents for town in towns)
    ):
        raise ValueError("checkpoint town scope must name unique stored scenario towns")
    states = {town: [AgentState.model_validate(s) for s in saved[town]] for town in towns}
    for town, people in states.items():
        if any(agent.definition.town != town for agent in people):
            raise ValueError("checkpoint residents must belong to their scoped town")
    return states


_UNKNOWN = object()


def _scope_of(checkpoint: dict):
    """Older single-town checkpoints saved the whole scenario's states. The
    original run envelope says which towns the run was really of, even if a
    later legacy resume incorrectly expanded that scope."""
    for event in checkpoint.get("events", []):
        if (
            isinstance(event, dict)
            and event.get("type") == "simulation_started"
            and "towns" in event
        ):
            return event["towns"]
    return _UNKNOWN
