"""The same package tells the same story, to the word, every time: in another
process, however long a model takes, and picked up again from a checkpoint."""

from __future__ import annotations

import asyncio
import json
import os
import random
import subprocess
import sys

import pytest
from conftest import REPO_ROOT, load_millbrook_scenario, load_nj11_scenario

from backend.core.event_bus import EventBus
from backend.providers.mock import MockProvider
from backend.simulation.orchestrator import SimulationOrchestrator

_ONE_RUN = """
import asyncio, hashlib, json, sys
sys.path.insert(0, {root!r})
from tests.test_determinism import told, orchestrator
town = orchestrator()
asyncio.run(town.run_full_simulation(preset="campaign", days=5))
print(hashlib.sha256(json.dumps(told(town._last_run_events)).encode()).hexdigest())
"""


@pytest.fixture(autouse=True)
def _own_folders(monkeypatch, tmp_path):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))


class Slow(MockProvider):
    """The mock, taking as long over an answer as it likes."""

    def __init__(self) -> None:
        super().__init__()
        self._lots = random.Random(1)

    async def call_agent(self, *args, **kwargs):
        await asyncio.sleep(self._lots.uniform(0.0005, 0.01))
        return await super().call_agent(*args, **kwargs)


class Paid(MockProvider):
    """The mock, but every call costs two cents."""

    provider_name = "paid"

    async def call_agent(self, *args, **kwargs):
        result = await super().call_agent(*args, **kwargs)
        self._usage.record(cost=0.02)
        return result


def orchestrator(provider=None, scenario=None) -> SimulationOrchestrator:
    return SimulationOrchestrator(
        provider or MockProvider(), EventBus(), scenario or load_millbrook_scenario()
    )


def told(events) -> list[dict]:
    """A run as a viewer gets it. Only the run's own name is a matter of luck."""
    rows = [e if isinstance(e, dict) else e.model_dump() for e in events]
    return [{k: v for k, v in row.items() if k != "run_id"} for row in rows]


def written(town: SimulationOrchestrator) -> tuple[list[dict], dict]:
    """The log and the account a run left in its folder."""
    events, account = (
        json.loads((town.last_run_dir / name).read_text(encoding="utf-8"))
        for name in ("events.json", "summary.json")
    )
    luck = ("run_id", "started_at", "ended_at")
    return told(events["events"]), {k: v for k, v in account.items() if k not in luck}


def pick_up(stopped: SimulationOrchestrator, provider=None, **asked) -> SimulationOrchestrator:
    """The same run, in another process that was told nothing but its name."""
    checkpoint = SimulationOrchestrator.load_checkpoint(stopped.last_run_dir)
    again = orchestrator(provider, stopped.scenario)
    asyncio.run(again.run_full_simulation(resume=checkpoint, **asked))
    return again


def test_two_runs_are_the_same_run_whatever_the_hash_seed():
    """Sets of strings iterate differently in every process. Nothing may
    depend on it."""
    seen = set()
    for seed in ("1", "2"):
        out = subprocess.run(
            [sys.executable, "-c", _ONE_RUN.format(root=REPO_ROOT)],
            env={
                **os.environ,
                "PYTHONHASHSEED": seed,
                "PYTHONPATH": os.path.join(REPO_ROOT, "tests"),
            },
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        seen.add(out.stdout.strip())
    assert len(seen) == 1


@pytest.mark.parametrize(
    ("load", "asked"),
    [(load_millbrook_scenario, {"preset": "campaign", "days": 4}), (load_nj11_scenario, {})],
)
def test_how_long_a_model_takes_does_not_change_the_story(load, asked):
    """Towns wait for each other at every step, so it makes no difference who
    is done talking first."""
    scenario = load()
    quick, slow = orchestrator(scenario=scenario), orchestrator(Slow(), scenario)
    for town in (quick, slow):
        asyncio.run(town.run_full_simulation(**asked))
    assert slow.agent_states == quick.agent_states
    assert slow.town_summaries == quick.town_summaries


# ── Picked up again ────────────────────────────────────────────────────────


@pytest.fixture(scope="module")
def whole(tmp_path_factory):
    """The last five days of Millbrook's campaign, never stopped."""
    folder = tmp_path_factory.mktemp("whole")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TOWNSHIP_RUNS_DIR", str(folder))
        patch.setenv("TOWNSHIP_CACHE_PATH", str(folder / "cache.json"))
        town = orchestrator()
        asyncio.run(town.run_full_simulation(preset="campaign", days=5))
    return town


def beats_until(plan, beat: str) -> int:
    """How many beats are over when the first one of this name is."""
    return next(spec.round for spec in plan if spec.beat == beat) + 1


@pytest.mark.parametrize(
    "stopped_after",
    [
        1,  # the very first beat
        3,  # the end of a day
        4,  # the middle of one
        "early",  # some have voted, most have not
        "night",  # the count is in, and nobody has slept on it
    ],
)
def test_a_resumed_run_is_the_run_it_would_have_been(whole, stopped_after):
    if isinstance(stopped_after, str):
        stopped_after = beats_until(whole.plan, stopped_after)
    first = orchestrator()
    asyncio.run(first.run_full_simulation(stopped_after, preset="campaign", days=5))
    again = pick_up(first)
    assert written(again) == written(whole)
    assert again.agent_states == whole.agent_states
    assert again.last_recap == whole.last_recap
    assert again.record.rollups == whole.record.rollups


def test_a_run_may_be_stopped_as_often_as_you_like(whole):
    town = orchestrator()
    asyncio.run(town.run_full_simulation(2, preset="campaign", days=5))
    for rounds in (7, 12, None):
        town = pick_up(town, num_rounds=rounds)
    assert written(town) == written(whole)


def test_a_run_that_ran_out_of_money_is_not_charged_twice_for_the_same_hour():
    """Everything that was paid for is in the account, and is played once."""
    unbroken = orchestrator(Paid())
    asyncio.run(unbroken.run_full_simulation(preset="campaign", days=5))
    first = orchestrator(Paid())
    asyncio.run(first.run_full_simulation(preset="campaign", days=5, budget_usd=1.5))
    # In the middle of a day.
    stop = first.stopped_at
    assert first.stopped_reason == "budget"
    assert any(s.day == stop["day"] and s.round > stop["round"] for s in first.plan)
    again = pick_up(first, Paid())

    (log, account), (expected, _) = written(again), written(unbroken)
    assert log[:-1] == expected[:-1]
    spent = [town.client.get_usage_report() for town in (first, again)]
    assert account["usage"]["total_calls"] == sum(report["total_calls"] for report in spent)
    assert account["usage"]["total_cost"] == pytest.approx(
        sum(report["total_cost"] for report in spent)
    )


def test_a_checkpoint_from_before_it_knew_its_calendar_still_loads(whole):
    """The first checkpoints kept the plan of their run, and none of what is
    needed to find it again. There was one for every day."""
    first = orchestrator()
    asyncio.run(first.run_full_simulation(8, preset="campaign", days=5))
    folder = first.last_run_dir / "checkpoints"
    latest = next(folder.iterdir())
    saved = json.loads(latest.read_text(encoding="utf-8"))
    for new in ("days", "until_election", "usage"):
        saved.pop(new)
    clocks = ("round", "phases", "clock", "day", "date", "weekday", "beat", "label")
    saved["plan"] = [spec.model_dump(include=set(clocks)) for spec in whole.plan]
    latest.write_text(json.dumps(saved), encoding="utf-8")
    (folder / "day-2.json").write_text("{}", encoding="utf-8")

    again = pick_up(first)
    assert written(again)[0] == written(whole)[0]
    assert [path.name for path in folder.iterdir()] == [f"day-{whole.plan[-1].day}.json"]
