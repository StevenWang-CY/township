"""Pause, speed, on to the next day, stop: a live run and a recording answer the
same transport, and nothing asked of one is still being asked of the next."""

from __future__ import annotations

import asyncio
import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import load_millbrook_scenario
from fastapi.testclient import TestClient

from backend.core.event_bus import EventBus
from backend.providers.mock import MockProvider
from backend.simulation import orchestrator
from backend.simulation.control import RunControl
from backend.simulation.orchestrator import SimulationOrchestrator


@pytest.fixture(autouse=True)
def _own_folders(monkeypatch, tmp_path):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))


def _town() -> SimulationOrchestrator:
    return SimulationOrchestrator(MockProvider(), EventBus(), load_millbrook_scenario())


async def _until(happens, within: float = 10.0) -> None:
    async with asyncio.timeout(within):
        while not happens():
            await asyncio.sleep(0.005)


def _log(town) -> list:
    return town.event_bus.get_event_log()


# ── A run ──────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "change", [lambda c: c.skip_day(3), lambda c: c.set_speed(64), lambda c: c.stop()]
)
def test_resting_between_beats_the_run_still_listens_to_the_transport(change):
    async def rest() -> float:
        control = RunControl()
        began = time.monotonic()
        resting = asyncio.create_task(control.rest(2, 30.0, began))
        await asyncio.sleep(0.05)
        change(control)
        await asyncio.wait_for(resting, timeout=5)
        return time.monotonic() - began

    assert asyncio.run(rest()) < 2


@pytest.mark.parametrize(
    "ask",
    [lambda c, day: c.skip_day(day), lambda c, day: c.pause(), lambda c, day: c.stop()],
    ids=["skip", "pause", "stop"],
)
def test_what_is_asked_in_the_last_hour_is_not_asked_of_the_next_run(ask, monkeypatch):
    """There is no next day to skip to, and nothing left to hold back."""
    monkeypatch.setattr(orchestrator, "hearing_time", lambda dialogue: 0.0)
    town = _town()

    async def note(event):
        if event.round == len(town.plan) - 1:
            ask(town.control, event.day)

    unsubscribe = town.event_bus.subscribe("round_started", note)
    asyncio.run(town.run_full_simulation(preset="campaign", days=1))
    unsubscribe()
    assert town.stopped_reason is None, "it was over anyway"
    status = town.status_dict()
    assert not status["paused"] and status["paused_reason"] is None
    # The next run takes its time.
    town.beat_pause_s = 0.1
    began = time.monotonic()
    asyncio.run(town.run_full_simulation(preset="campaign", days=1))
    assert time.monotonic() - began > 0.1 * (len(town.plan) - 1)


@pytest.mark.parametrize("paused", [False, True])
def test_a_run_stops_when_the_hour_is_over_and_can_be_picked_up(paused):
    town = _town()

    async def note(event):
        if event.round == 1:
            town.beat_pause_s = 30.0
            if paused:
                town.control.pause()

    async def go():
        town.event_bus.subscribe("round_started", note)
        running = asyncio.create_task(town.run_full_simulation(preset="campaign", days=2))
        await _until(lambda: _log(town)[-1:] and getattr(_log(town)[-1], "round", 0) == 1)
        town.control.stop()
        await asyncio.wait_for(running, timeout=5)

    asyncio.run(go())
    assert town.stopped_reason == "stopped"
    assert town.stopped_at == {"day": 9, "beat": "midday", "round": 1}
    ends = [e.round for e in town._last_run_events if e.type == "round_ended"]
    assert ends == [0, 0, 1, 1], "nobody is stopped in the middle of an hour"
    account = json.loads((town.last_run_dir / "summary.json").read_text(encoding="utf-8"))
    assert account["stopped_reason"] == "stopped"
    checkpoint = SimulationOrchestrator.load_checkpoint(town.last_run_dir)
    assert (checkpoint["day"], checkpoint["round"]) == (9, 1)


# ── A recording ────────────────────────────────────────────────────────────


@pytest.fixture()
def recorded():
    """The last two days of a campaign, and the morning after."""
    town = _town()
    asyncio.run(town.run_full_simulation(preset="campaign", days=2))
    return town.last_run_dir


def test_a_recording_is_paused_hurried_skipped_and_stopped_like_a_run(recorded):
    async def go():
        town = _town()
        control = town.control
        showing = asyncio.create_task(town.play_recording(recorded / "events.json"))
        await _until(lambda: town.status_dict()["day"] == 9)
        status = town.status_dict()
        assert town.is_playing and not town.is_running
        assert (status["preset"], status["beat"], status["total_days"]) == (
            "campaign",
            "morning",
            3,
        )
        assert status["progress"] == 1 / 8 and status["budget"] is None

        control.pause()
        await asyncio.sleep(0.3)  # whatever was on its way has gone out
        held = len(_log(town))
        await asyncio.sleep(0.2)
        assert len(_log(town)) == held and town.status_dict()["paused"]

        control.resume()
        control.set_speed(1000)
        await _until(lambda: len(_log(town)) > held + 60)
        control.set_speed(0.25)

        day = town.status_dict()["day"]
        control.skip_day(day)
        await _until(lambda: town.status_dict()["day"] == day + 1)
        assert control.skip_to_day is None
        reached = len(_log(town))
        await asyncio.sleep(0.2)
        assert len(_log(town)) < reached + 20, "the new day takes its time again"

        control.stop()
        await asyncio.wait_for(showing, timeout=2)
        assert not town.is_playing and town.active_operation is None
        return town

    town = asyncio.run(go())
    log = _log(town)
    assert [e.type for e in log].count("simulation_ended") == 1
    # Everybody watching is told that it is over, and only what they have seen.
    ending = log[-1].summary
    assert ending["stopped_reason"] == "stopped"
    last = [e.summary[0] for e in log if e.type == "round_ended"][-2:]
    assert sorted(ending["town_summaries"], key=lambda t: t["town"]) == sorted(
        last, key=lambda t: t["town"]
    )
    assert sum(ending["overall_opinions"].values()) == 38
    # The server's own run is what it was.
    assert town.status_dict()["day"] is None and town.district_summary is None


def test_whoever_is_watching_keeps_up_with_a_recording_that_is_skipped_through(recorded):
    class Page:
        def __init__(self):
            self.told = []

        async def send_text(self, message):
            # A slow line, or a machine with other things to do.
            await asyncio.sleep(0.001)
            self.told.append(json.loads(message)["type"])

    async def go():
        town, page = _town(), Page()
        await town.event_bus.subscribe_ws(page)
        showing = asyncio.create_task(town.play_recording(recorded / "events.json"))
        await _until(lambda: town.status_dict()["day"] is not None)
        town.control.skip_day(99)
        await showing
        await _until(lambda: page.told[-1:] == ["simulation_ended"])
        return town, page

    town, page = asyncio.run(go())
    assert page.told == [e.type for e in _log(town)]
    assert len(page.told) > EventBus.WS_LIVE_BACKLOG_LIMIT


def test_somebody_who_stopped_reading_does_not_hold_a_recording_up(recorded, monkeypatch):
    class Asleep:
        async def send_text(self, message):
            await asyncio.Event().wait()

    monkeypatch.setattr(EventBus, "WS_SEND_TIMEOUT_SECONDS", 0.05)

    async def go():
        town = _town()
        town.event_bus.register_ws(Asleep())
        showing = asyncio.create_task(town.play_recording(recorded / "events.json"))
        await _until(lambda: town.status_dict()["day"] is not None)
        town.control.skip_day(99)
        await asyncio.wait_for(showing, timeout=20)
        return town

    town = asyncio.run(go())
    assert _log(town)[-1].type == "simulation_ended"


def test_a_recording_gives_way_to_anything_new(recorded, monkeypatch):
    """At the pace people talk a campaign lasts two hours."""
    from backend.main import app

    town = _town()
    for name, value in (
        ("orchestrator", town),
        ("event_bus", town.event_bus),
        ("scenario", town.scenario),
        ("anthropic_client", town.client),
    ):
        monkeypatch.setattr(app.state, name, value)
    with TestClient(app) as client, ThreadPoolExecutor() as pool:

        def show():
            """The request is over when the recording is."""
            watching = pool.submit(
                client.post, "/api/simulation/replay", json={"run_id": recorded.name}
            )
            began = time.monotonic()
            while client.get("/api/simulation/status").json()["day"] is None:
                assert time.monotonic() - began < 10
                time.sleep(0.01)
            return watching

        for path in ("pause", "skip-day", "stop"):
            assert client.post(f"/api/simulation/{path}").status_code == 409, "nothing is on"

        watching = show()
        status = client.get("/api/simulation/status").json()
        assert (status["status"], status["is_running"], status["day"]) == ("running", True, 9)
        assert (status["current_round"], status["total_rounds"]) == (0, 8)
        assert status["run_id"] == recorded.name
        assert client.post("/api/simulation/pause").json()["paused"] is True
        assert client.post("/api/simulation/speed", json={"multiplier": 16}).json()["speed"] == 16
        assert client.post("/api/simulation/skip-day").json() == {
            "status": "skipping",
            "to_day": 10,
        }
        assert client.post("/api/simulation/stop").json()["status"] == "stopping"
        assert watching.result(timeout=5).json()["status"] == "replaying"
        assert client.get("/api/simulation/status").json()["status"] == "idle"

        watching = show()
        asked = client.post("/api/gods-view", json={"description": "The bridge is closed."})
        assert asked.status_code == 200 and watching.result(timeout=5)

        watching = show()
        another = show()
        assert watching.result(timeout=5)
        started = client.post("/api/simulation/start", json={"rounds": 1})
        assert started.status_code == 200 and another.result(timeout=5)
        assert client.get("/api/simulation/status").json()["status"] == "completed"
