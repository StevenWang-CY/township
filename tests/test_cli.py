"""
CLI tests (typer CliRunner) — zero credentials, zero network.

Covers:
  - `township scenarios` lists the shipped packages
  - `township new-scenario` scaffolds a package that loads via load_scenario
    and passes the persona-lint invariants out of the box
  - `township new-agent` writes frontmatter that parses and lands on the
    scenario's stance roster
  - `township run` completes a 1-round mock town run, printing the recap and
    the run directory

Everything is written to tmp dirs and cleaned up by pytest.
"""

import json
import os
from pathlib import Path

from typer.testing import CliRunner

import backend.cli as cli
from backend.cli import app
from backend.core.agent_loader import load_agent
from backend.core.event_bus import EventBus
from backend.core.scenario import CANONICAL_CORE_NOTICE, load_scenario
from backend.providers.mock import MockProvider
from backend.simulation.arguments import ArgumentLibrary, imbalances
from backend.simulation.influence import InfluenceModel
from backend.simulation.orchestrator import SimulationOrchestrator

REPO = Path(__file__).resolve().parents[1]
runner = CliRunner()


def test_scenarios_lists_shipped_packages():
    result = runner.invoke(app, ["scenarios"])
    assert result.exit_code == 0, result.output
    assert "nj11-2026" in result.output
    assert "millbrook-budget" in result.output
    # What each package hands its options, before anyone says a word.
    assert result.output.count("Reasons: ") == 2
    assert "Headlines (campaign): " in result.output
    assert "Uneven" not in result.output


def test_serve_warns_when_compiled_ui_is_missing(tmp_path, monkeypatch):
    import uvicorn

    called = {}
    monkeypatch.setattr(cli, "FRONTEND_DIST", tmp_path / "missing-frontend")
    monkeypatch.setattr(uvicorn, "run", lambda *args, **kwargs: called.update(kwargs))

    result = runner.invoke(app, ["serve", "--host", "127.0.0.1", "--port", "8123"])

    assert result.exit_code == 0, result.output
    assert "API-only mode" in result.output
    assert "Docker image" in result.output
    assert called == {
        "host": "127.0.0.1",
        "port": 8123,
        "reload": False,
        "timeout_graceful_shutdown": 3,
    }


def test_serve_defaults_to_loopback(tmp_path, monkeypatch):
    import uvicorn

    called = {}
    monkeypatch.setattr(cli, "FRONTEND_DIST", tmp_path / "missing-frontend")
    monkeypatch.setattr(uvicorn, "run", lambda *args, **kwargs: called.update(kwargs))

    result = runner.invoke(app, ["serve"])

    assert result.exit_code == 0, result.output
    assert called["host"] == "127.0.0.1"


def test_new_scenario_scaffold_loads_and_lints(tmp_path):
    result = runner.invoke(app, ["new-scenario", "test-town-vote", "--dir", str(tmp_path)])
    assert result.exit_code == 0, result.output
    scenario_dir = tmp_path / "test-town-vote"
    assert (scenario_dir / "scenario.json").is_file()

    # Must LOAD — load_scenario validates config, towns, and agent leans.
    sc = load_scenario(scenario_dir)
    assert sc.id == "test-town-vote"
    assert sc.agents, "scaffold shipped no agents"
    assert sc.responsible_use.core_notice == CANONICAL_CORE_NOTICE
    assert all(sc.responsible_use.model_dump().values())
    # It shows an author where the reasons go, and is even-handed about them.
    library = ArgumentLibrary(sc, InfluenceModel(sc))
    assert set(library.authored) == set(sc.option_ids)
    assert imbalances(library) == []

    # Persona-lint invariants (mirrors tests/test_persona_lint.py).
    valid = set(sc.valid_stance_ids)
    known_names = set()
    for defs in sc.agents.values():
        for d in defs:
            known_names.add(d.name.lower())
    for town, defs in sc.agents.items():
        assert town in sc.towns
        landmark_names = {lm.get("name") for lm in sc.towns[town].get("landmarks", [])}
        for d in defs:
            assert d.initial_lean in valid
            assert d.town == town
            for rel in d.relationships:
                assert rel.get("agent", "").lower() in known_names
            for entry in d.routine:
                assert entry.get("location") in landmark_names

    # Refuses to clobber an existing scenario.
    again = runner.invoke(app, ["new-scenario", "test-town-vote", "--dir", str(tmp_path)])
    assert again.exit_code != 0


def test_installed_cli_authors_and_runs_from_working_directory(tmp_path, monkeypatch):
    """A wheel must never scaffold into site-packages or lose cwd scenarios."""
    installed_root = tmp_path / "site-packages"
    installed_root.mkdir()
    monkeypatch.setattr(cli, "PROJECT_ROOT", installed_root)
    monkeypatch.setattr(cli, "BUNDLED_SCENARIOS_DIR", installed_root / "scenarios")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "latest-cache.json"))

    scaffold = runner.invoke(app, ["new-scenario", "wheel-authored"])

    assert scaffold.exit_code == 0, scaffold.output
    authored = tmp_path / "scenarios" / "wheel-authored"
    assert (authored / "scenario.json").is_file()
    assert not (installed_root / "scenarios").exists()

    run_result = runner.invoke(
        app,
        ["run", "--scenario", "wheel-authored", "--provider", "mock", "--rounds", "1"],
    )
    assert run_result.exit_code == 0, run_result.output
    assert "Scenario: wheel-authored" in run_result.output


def test_new_agent_writes_valid_frontmatter(tmp_path):
    scaffold = runner.invoke(app, ["new-scenario", "test-agent-home", "--dir", str(tmp_path)])
    assert scaffold.exit_code == 0, scaffold.output

    result = runner.invoke(
        app,
        [
            "new-agent",
            "test-agent-home",
            "townsville",
            "--name",
            "Jamie Q. Public",
            "--dir",
            str(tmp_path),
        ],
    )
    assert result.exit_code == 0, result.output

    agent_path = tmp_path / "test-agent-home" / "agents" / "townsville" / "jamie-q-public.md"
    assert agent_path.is_file()

    definition = load_agent(agent_path)
    sc = load_scenario(tmp_path / "test-agent-home")
    assert definition.name == "Jamie Q. Public"
    assert definition.town == "townsville"
    assert definition.initial_lean == sc.undecided_id
    assert definition.top_concerns
    assert definition.model is None  # provider configuration is the default

    # The whole scenario still loads with the new resident in it.
    sc2 = load_scenario(tmp_path / "test-agent-home")
    assert any(d.name == "Jamie Q. Public" for defs in sc2.agents.values() for d in defs)

    # Unknown town is refused.
    bad = runner.invoke(
        app,
        [
            "new-agent",
            "test-agent-home",
            "atlantis",
            "--name",
            "Nobody Home",
            "--dir",
            str(tmp_path),
        ],
    )
    assert bad.exit_code != 0


def test_scaffolds_reject_path_traversal(tmp_path):
    scenarios_root = tmp_path / "scenarios"

    bad_scenario = runner.invoke(app, ["new-scenario", "../escaped", "--dir", str(scenarios_root)])
    assert bad_scenario.exit_code != 0
    assert not (tmp_path / "escaped").exists()

    scaffold = runner.invoke(app, ["new-scenario", "safe-home", "--dir", str(scenarios_root)])
    assert scaffold.exit_code == 0, scaffold.output

    bad_agent = runner.invoke(
        app,
        [
            "new-agent",
            "safe-home",
            "townsville",
            "--name",
            "../../escaped",
            "--dir",
            str(scenarios_root),
        ],
    )
    assert bad_agent.exit_code != 0
    assert not (tmp_path / "escaped.md").exists()


def test_run_single_town_mock_completes(tmp_path, monkeypatch):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    # The CLI sets LLM_PROVIDER itself; setting it here too makes monkeypatch
    # restore the pre-test value so the env never leaks into other tests.
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    result = runner.invoke(
        app,
        [
            "run",
            "--scenario",
            "millbrook-budget",
            "--provider",
            "mock",
            "--town",
            "millbrook-village",
            "--rounds",
            "1",
        ],
    )
    assert result.exit_code == 0, result.output
    assert "millbrook-village" in result.output
    assert "Run saved to:" in result.output
    # The recap headline made it to the terminal.
    assert "# " in result.output

    run_dirs = list((tmp_path / "runs").iterdir())
    assert len(run_dirs) == 1
    assert (run_dirs[0] / "recap.md").is_file()
    assert os.environ.get("TOWNSHIP_RUNS_DIR", "").startswith(str(tmp_path))


def test_a_run_can_also_be_written_out_as_a_demo_feed(tmp_path, monkeypatch):
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "latest.json"))
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    feed = tmp_path / "feed.json"
    result = runner.invoke(
        app,
        ["run", "--scenario", "millbrook-budget", "--provider", "mock", "--preset", "quick"]
        + ["--rounds", "2", "--demo-out", str(feed)],
    )
    assert result.exit_code == 0, result.output
    saved = json.loads(feed.read_text(encoding="utf-8"))
    assert saved["events"][0]["type"] == "simulation_started"
    assert saved["events"][-1]["type"] == "simulation_ended"
    assert saved["responsible_use"]["core_notice"] == CANONICAL_CORE_NOTICE


def test_a_stopped_campaign_is_resumed_by_its_name_alone(tmp_path, monkeypatch):
    """Which scenario, which days, which towns: the run knows all that itself."""
    runs = tmp_path / "runs"
    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(runs))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))
    monkeypatch.setenv("MOCK_DELAY_S", "0")
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.delenv("SCENARIO", raising=False)

    def run(*args: str):
        return runner.invoke(app, ["run", "--provider", "mock", *args])

    first = run(
        *("--scenario", "millbrook-budget", "--preset", "campaign", "--rounds", "4"),
        *("--days", "2", "--until-election"),
    )
    assert first.exit_code == 0, first.output
    (folder,) = runs.iterdir()

    for args, why in (
        (("--resume", folder.name, "--town", "millbrook-village"), "leave out --town"),
        (("--resume", folder.name, "--scenario", "nj11-2026"), "different scenario"),
        (("--resume", "20260101-000000-nobody"), "no checkpoint"),
    ):
        refused = run(*args)
        # The message comes in a box, and wrapped to fit it.
        message = " ".join(refused.output.replace("│", " ").split())
        assert refused.exit_code == 2 and why in message, refused.output
    assert list(runs.iterdir()) == [folder]

    again = run("--resume", folder.name)
    assert again.exit_code == 0, again.output
    assert "Preset: campaign | 7 rounds over 2 days (2026-11-02 → 2026-11-03)" in again.output
    assert f"Resuming {folder.name} from day 10: 3 rounds to go" in again.output
    assert list(runs.iterdir()) == [folder]
    over = run("--resume", folder.name)
    assert over.exit_code == 2 and "nothing left" in over.output


def test_a_budget_that_does_not_cover_the_first_hour_buys_nothing(tmp_path, monkeypatch):
    class Paid(MockProvider):
        provider_name = "paid"

    monkeypatch.setenv("TOWNSHIP_RUNS_DIR", str(tmp_path / "runs"))
    monkeypatch.setenv("TOWNSHIP_CACHE_PATH", str(tmp_path / "cache.json"))
    monkeypatch.setattr("backend.providers.create_provider", lambda **_: Paid())
    recording = tmp_path / "recording.json"
    recording.write_text("the last good one", encoding="utf-8")
    result = runner.invoke(
        app,
        ["run", "--scenario", "millbrook-budget", "--budget", "0.05", "--demo-out", str(recording)],
    )
    assert result.exit_code == 1
    assert "$0.05 does not cover the first beat. Nothing was played." in result.output
    assert recording.read_text(encoding="utf-8") == "the last good one"
    assert not (tmp_path / "runs").exists() and not (tmp_path / "cache.json").exists()


def test_the_cost_estimate_counts_only_the_written_voices(tmp_path, monkeypatch):
    """Neighbors never reach the model, so a paid campaign is priced without them."""
    scenario = load_scenario(REPO / "scenarios" / "millbrook-budget")
    orchestrator = SimulationOrchestrator(MockProvider(), EventBus(), scenario)
    towns = list(orchestrator.agent_states)
    reflect = next(s for s in scenario.plan_for("campaign") if s.phases == ["reflect"])
    voices = sum(d.tier == "voice" for people in scenario.agents.values() for d in people)
    assert orchestrator.planned_calls(reflect, towns) == voices
