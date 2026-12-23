"""The neighbors tier: generated background residents committed as scenario
data, loaded behind the voices, run by the influence ledger — never the model."""

from __future__ import annotations

import asyncio
import json
import random
import shutil
from collections import Counter
from pathlib import Path

import pytest
from conftest import (
    MILLBROOK_SCENARIO_DIR,
    NJ11_SCENARIO_DIR,
    SCENARIOS_DIR,
    FakeClient,
    load_nj11_scenario,
)
from typer.testing import CliRunner

from backend.cli import app
from backend.community.neighbors import (
    MAX_PER_TOWN,
    MIN_PER_TOWN,
    NEIGHBORS_FILENAME,
    _allocate,
    _household_for,
    count_for_town,
    defaults,
    generate_neighbors,
    load_neighbors_file,
    neighbor_to_definition,
)
from backend.core.agent_loader import agent_id_from_name
from backend.core.event_bus import EventBus
from backend.core.scenario import load_scenario
from backend.core.types import AgentState
from backend.core.wire import agent_state_to_wire
from backend.simulation.context import Context
from backend.simulation.orchestrator import SimulationOrchestrator


@pytest.fixture(scope="module")
def scenario():
    return load_nj11_scenario()


def _voices(scenario, town):
    return [d for d in scenario.agents[town] if d.tier == "voice"]


def _neighbors(scenario, town):
    return [d for d in scenario.agents[town] if d.tier == "neighbor"]


def _population(scenario, town) -> int:
    return int((scenario.towns[town].get("demographics") or {}).get("population") or 0)


@pytest.mark.parametrize("package", [NJ11_SCENARIO_DIR, MILLBROOK_SCENARIO_DIR])
def test_committed_files_match_the_generator(package):
    """Same seed → the same file, town after town (ids accumulate across towns)."""
    scenario = load_scenario(package)
    taken: set[str] = set()
    for town in scenario.town_ids:
        path = Path(package) / "agents" / town / NEIGHBORS_FILENAME
        committed = json.loads(path.read_text())
        seed = committed["seed"]
        generated = generate_neighbors(scenario, town, seed=seed, avoid_ids=set(taken))
        assert generated == committed, f"{town}: regenerate with `township new-neighbors`"
        again = generate_neighbors(scenario, town, seed=seed, avoid_ids=set(taken))
        assert again == generated
        taken.update(agent_id_from_name(nb["name"]) for nb in generated["neighbors"])


def test_counts_scale_with_population_within_bounds(scenario):
    counts = {t: count_for_town(scenario, t) for t in scenario.town_ids}
    assert all(MIN_PER_TOWN <= n <= MAX_PER_TOWN for n in counts.values())
    pops = {t: _population(scenario, t) for t in scenario.town_ids}
    smallest, largest = min(pops, key=pops.get), max(pops, key=pops.get)
    assert counts[smallest] == MIN_PER_TOWN and counts[largest] == MAX_PER_TOWN
    for town in scenario.town_ids:
        assert len(_neighbors(scenario, town)) == counts[town]


def test_ids_unique_across_the_district(scenario):
    ids = [agent_id_from_name(d.name) for v in scenario.agents.values() for d in v]
    assert len(ids) == len(set(ids))


def test_lean_mix_follows_the_authored_community(scenario):
    cfg = json.loads((Path(NJ11_SCENARIO_DIR) / "community.json").read_text())
    for town in scenario.town_ids:
        mix = cfg["towns"][town]["lean_mix"]
        nbs = _neighbors(scenario, town)
        for lean, share in mix.items():
            got = sum(1 for d in nbs if d.initial_lean == lean) / len(nbs)
            assert abs(got - share) <= 0.10, f"{town} {lean}: {got:.2f} vs {share:.2f}"


def test_the_odd_neighbor_out_is_not_always_for_whoever_is_first_in_the_alphabet():
    """Nine people and four stances: one of them gets a third. Town by town it
    should not be the same one."""
    mix = {"a": 0.25, "b": 0.25, "c": 0.25, "undecided": 0.25}
    extra = Counter()
    for n in range(20):
        counts = Counter(_allocate(random.Random(1), 9, mix, f"town {n}"))
        assert counts == Counter(_allocate(random.Random(1), 9, mix, f"town {n}"))
        extra.update(stance for stance, count in counts.items() if count == 3)
    assert set(extra) == set(mix)


def test_routine_stops_resolve_to_landmarks(scenario):
    for town in scenario.town_ids:
        names = {lm["name"] for lm in scenario.towns[town].get("landmarks", [])}
        for d in _neighbors(scenario, town):
            assert d.routine, d.name
            for entry in d.routine:
                loc = entry["location"]
                if ": " in loc:
                    other, landmark = loc.split(": ", 1)
                    assert other in scenario.towns and other != town
                    assert landmark in {lm["name"] for lm in scenario.towns[other]["landmarks"]}
                else:
                    assert loc in names, f"{d.name}: {loc}"


def test_households_suit_their_age(scenario):
    ages = {h["text"]: h["ages"] for h in defaults()["households"]}
    for town in scenario.town_ids:
        for d in _neighbors(scenario, town):
            youngest, oldest = ages[d.household]
            assert youngest <= d.age <= oldest, f"{d.name}, {d.age}: {d.household}"
    # A package may still list its own as plain text.
    assert _household_for(random.Random(1), ["On a boat"], 30, "Ada") == "On a boat"


def test_definitions_are_fictional_and_toolless(scenario):
    for town in scenario.town_ids:
        for d in _neighbors(scenario, town):
            assert d.tools == []
            assert "not a real person" in d.system_prompt
            assert d.top_concerns and 2 <= len(d.top_concerns) <= 3
            assert 0.0 <= (d.turnout or 0) <= 1.0 and 0.0 <= (d.persuadability or 0) <= 1.0
        for v in _voices(scenario, town):
            assert v.tools


def test_loader_rejects_unknown_and_missing_keys(scenario, tmp_path):
    src = Path(NJ11_SCENARIO_DIR) / "agents" / "dover" / NEIGHBORS_FILENAME
    data = json.loads(src.read_text())
    data["neighbors"][0]["favourite_color"] = "teal"
    bad = tmp_path / NEIGHBORS_FILENAME
    bad.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        load_neighbors_file(bad, "dover", scenario)
    data["neighbors"][0].pop("favourite_color")
    data["neighbors"][0].pop("routine")
    bad.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        load_neighbors_file(bad, "dover", scenario)


def test_neighbor_definition_round_trips(scenario):
    path = Path(NJ11_SCENARIO_DIR) / "agents" / "dover" / NEIGHBORS_FILENAME
    nb = json.loads(path.read_text())["neighbors"][0]
    d = neighbor_to_definition(nb, "dover", scenario)
    assert d.tier == "neighbor" and d.town == "dover" and d.name == nb["name"]
    assert d.initial_lean == nb["initial_lean"] and d.issue_weights == nb["issue_weights"]


def _state(d) -> AgentState:
    return AgentState(
        agent_id=agent_id_from_name(d.name), definition=d, current_location=d.routine[0]["location"]
    )


def test_wire_carries_tier_and_home_town(scenario):
    wire = agent_state_to_wire(_state(_neighbors(scenario, "dover")[0]), scenario)
    assert wire["tier"] == "neighbor" and wire["home_town"] == "dover"
    assert agent_state_to_wire(_state(_voices(scenario, "dover")[0]), scenario)["tier"] == "voice"


@pytest.mark.parametrize("towns", ["dover", None])
def test_neighbors_never_reach_the_model(scenario, monkeypatch, towns):
    """Every model call is for a voice: in one town, and across the district,
    where neighbors commute, talk to visitors and go to events. They still form
    opinions and talk, and the summary keeps the tiers apart."""
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    prompts: list[str] = []
    original = Context.call

    async def spy(self, *, prior=None, **kwargs):
        prompts.append(kwargs["system_prompt"])
        return await original(self, prior=prior, **kwargs)

    monkeypatch.setattr(Context, "call", spy)
    bus = EventBus()
    orch = SimulationOrchestrator(anthropic_client=FakeClient(), event_bus=bus, scenario=scenario)
    if towns:
        summaries = {towns: asyncio.run(orch.run_single_town(towns, num_rounds=3))}
    else:
        asyncio.run(orch.run_full_simulation(num_rounds=4))
        summaries = orch.town_summaries
    residents = {agent_id_from_name(d.name): d for t in summaries for d in scenario.agents[t]}
    voices = {i for i, d in residents.items() if d.tier == "voice"}
    assert prompts, "the voices must still talk to the model"
    openings = tuple(residents[i].system_prompt for i in voices)
    assert all(p.startswith(openings) for p in prompts)
    log = bus.get_event_log()
    seeds = [e for e in log if e.type == "opinion_changed" and e.round == 0]
    assert len(seeds) == len(residents)
    speech = [e for e in log if e.type == "agent_speech" and e.agent_id not in voices]
    assert speech, "neighbors speak for themselves"
    talks = [set(e.conversation.participants) for e in log if e.type == "conversation_started"]
    assert any(talk & voices for talk in talks)
    assert any(not talk & voices for talk in talks), "neighbors talk to each other, too"
    for town, summary in summaries.items():
        assert set(summary.by_tier) == {"voice", "neighbor"}
        assert sum(summary.by_tier["voice"].values()) == len(_voices(scenario, town))
        assert sum(summary.by_tier["neighbor"].values()) == len(_neighbors(scenario, town))


# ── township new-neighbors ─────────────────────────────────────────────────


@pytest.fixture()
def package(tmp_path, monkeypatch):
    """A copy of a shipped package, which the command may do as it likes with."""

    def copied(name: str) -> Path:
        skip = shutil.ignore_patterns("demo")
        shutil.copytree(Path(SCENARIOS_DIR) / name, tmp_path / name, ignore=skip)
        monkeypatch.setenv("TOWNSHIP_SCENARIOS_DIR", str(tmp_path))
        return tmp_path / name

    return copied


def _new_neighbors(folder: Path, *options: str):
    return CliRunner().invoke(app, ["new-neighbors", folder.name, *options])


def _files(folder: Path) -> dict[Path, bytes]:
    return {path: path.read_bytes() for path in folder.rglob("*") if path.is_file()}


@pytest.mark.parametrize(
    ("name", "options"),
    [("millbrook-budget", ["--per-town", "14"]), ("nj11-2026", ["--seed", "8"])],
)
def test_new_neighbors_leave_a_package_that_loads(package, name, options):
    """cast.json describes people one by one, the old neighbors among them."""
    folder = package(name)
    before = (folder / "cast.json").read_text().splitlines()
    result = _new_neighbors(folder, *options, "--force")
    assert result.exit_code == 0, result.output
    scenario = load_scenario(folder)
    assert "cast.json no longer describes the neighbors who are gone." in result.output
    if "--per-town" in options:
        assert {len(_neighbors(scenario, town)) for town in scenario.town_ids} == {14}
    # Everybody who was written by hand keeps the look they were given, and the
    # file is still the one its authors know, less a few lines.
    after = (folder / "cast.json").read_text().splitlines()
    assert {line.rstrip(",") for line in after} < {line.rstrip(",") for line in before}
    looks = {i for part in json.loads("\n".join(after)).values() for i in part}
    was = {i for part in json.loads("\n".join(before)).values() for i in part}
    voices = {agent_id_from_name(d.name) for t in scenario.town_ids for d in _voices(scenario, t)}
    assert voices and was & voices == looks & voices
    # And it can be asked again.
    assert _new_neighbors(folder, "--force").exit_code == 0
    assert load_scenario(folder)


def test_a_package_that_would_not_load_is_left_as_it_was(package):
    """Somebody written by hand is friends with a neighbor who would be gone."""
    folder = package("millbrook-budget")
    captain = folder / "agents" / "harlow-crossing" / "fire-captain.md"
    known = "relationships:\n"
    nancy = '  - { agent: "Nancy Allen", type: "friend", context: "Next door", strength: 0.5 }\n'
    captain.write_text(captain.read_text().replace(known, known + nancy, 1))
    assert load_scenario(folder)
    before = _files(folder)
    result = _new_neighbors(folder, "--seed", "8", "--force")
    assert result.exit_code == 1
    assert "Nothing was changed." in result.output and "Nancy Allen" in result.output
    assert _files(folder) == before


def test_without_being_told_to_it_replaces_nobody(package):
    """And it does not fill up the first town before it finds the second one full."""
    folder = package("millbrook-budget")
    (folder / "agents" / "millbrook-village" / NEIGHBORS_FILENAME).unlink()
    (folder / "cast.json").unlink()
    before = _files(folder)
    result = _new_neighbors(folder)
    assert result.exit_code == 2 and "--force" in result.output
    assert _files(folder) == before
