"""
Township CLI — `township serve | run | replay | scenarios | new-scenario | new-agent |
new-neighbors`.

Plain terminal output, no TUI. Heavy imports happen inside commands so
`township --help` stays instant.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from pathlib import Path

import typer

app = typer.Typer(
    name="township",
    help="Township — a civic deliberation engine. AI residents deliberate in a living pixel town.",
    no_args_is_help=True,
    add_completion=False,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BUNDLED_SCENARIOS_DIR = PROJECT_ROOT / "scenarios"
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

# Shared option singleton (module-level so it isn't re-built per call — B008).
_DEST_DIR_OPTION = typer.Option(
    None, "--dir", help="Scenarios parent directory (default: scenarios/)."
)


_SCENARIO_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _authoring_scenarios_dir() -> Path:
    """Writable default for scenario scaffolds in source and wheel installs."""
    override = os.environ.get("TOWNSHIP_SCENARIOS_DIR")
    if override:
        path = Path(override).expanduser()
        return path if path.is_absolute() else Path.cwd() / path
    if (PROJECT_ROOT / "pyproject.toml").is_file():
        return BUNDLED_SCENARIOS_DIR
    return Path.cwd() / "scenarios"


def _slug(name: str) -> str:
    """Turn a display name into a safe filename stem."""
    if "/" in name or "\\" in name or "\0" in name:
        raise ValueError("agent name cannot contain path separators")
    slug = re.sub(r"[^\w]+", "-", name.casefold()).strip("-_")
    slug = re.sub(r"[-_]+", "-", slug)
    if not slug:
        raise ValueError("agent name must contain at least one letter or number")
    return slug


def _direct_child(root: Path, child: str, *, label: str) -> Path:
    """Return ``root/child`` only when it resolves to a direct child of root."""
    resolved_root = root.resolve()
    candidate = resolved_root / child
    if candidate.is_symlink():
        raise ValueError(f"{label} must not be a symbolic link")
    resolved_child = candidate.resolve()
    if resolved_child.parent != resolved_root:
        raise ValueError(f"{label} must resolve directly beneath {resolved_root}")
    return resolved_child


def _scenario_child(root: Path, scenario_id: str) -> Path:
    if not _SCENARIO_ID_RE.fullmatch(scenario_id):
        raise ValueError("scenario id must use lowercase letters, numbers, and single hyphens")
    return _direct_child(root, scenario_id, label="scenario directory")


@app.command()
def serve(
    host: str = typer.Option(
        "127.0.0.1",
        help="Bind address. Use 0.0.0.0 only for an intentionally protected deployment.",
    ),
    port: int = typer.Option(8001, help="Port."),
    scenario: str = typer.Option(None, help="Scenario id (sets SCENARIO)."),
    provider: str = typer.Option(None, help="LLM provider (sets LLM_PROVIDER)."),
    reload: bool = typer.Option(False, help="Auto-reload on code changes."),
):
    """Start the Township API server (backend.main:app)."""
    if scenario:
        os.environ["SCENARIO"] = scenario
    if provider:
        os.environ["LLM_PROVIDER"] = provider
    if not (FRONTEND_DIST / "index.html").is_file():
        typer.secho(
            "API-only mode: no compiled Township UI is bundled here. "
            "Use the Docker image for the complete app, or run the frontend "
            "from a source checkout.",
            fg=typer.colors.YELLOW,
            err=True,
        )
    import uvicorn

    # A run in progress would keep the server, and its model calls, going long
    # after Ctrl-C.
    uvicorn.run(
        "backend.main:app", host=host, port=port, reload=reload, timeout_graceful_shutdown=3
    )


@app.command()
def run(
    scenario: str = typer.Option(
        None, help="Scenario id (default: SCENARIO env or nj11-2026; a resumed run knows its own)."
    ),
    town: str = typer.Option(None, help="Run a single town instead of the whole district."),
    rounds: int = typer.Option(None, help="Cap the run at the first N rounds of the plan."),
    provider: str = typer.Option(None, help="LLM provider (sets LLM_PROVIDER)."),
    preset: str = typer.Option(
        None,
        help="quick (the manifest's round plan) or campaign (the multi-day calendar; default when the scenario declares one).",
    ),
    days: int = typer.Option(
        None, help="Campaign only: run the last N days so the election is reached."
    ),
    until_election: bool = typer.Option(
        False, "--until-election", help="Campaign only: stop on election night."
    ),
    budget: float = typer.Option(
        None, help="Stop cleanly before spending more than this many USD (paid providers)."
    ),
    yes: bool = typer.Option(
        False, "--yes", "-y", help="Skip the cost confirmation for paid campaign runs."
    ),
    demo_out: str = typer.Option(
        None, "--demo-out", help="Also write the run as a demo replay cache (JSON path)."
    ),
    resume: str = typer.Option(
        None,
        "--resume",
        help="Go on with a persisted campaign run (runs/<run_id>) where it stopped, on the calendar it was started with.",
    ),
):
    """Run a headless simulation, then print the recap and the run directory."""
    if provider:
        os.environ["LLM_PROVIDER"] = provider
    # Headless runs don't need the mock's animation pacing.
    os.environ.setdefault("MOCK_DELAY_S", "0")

    from .core.event_bus import EventBus
    from .core.scenario import load_scenario_with_fallback
    from .core.storage import runs_root
    from .providers import create_provider
    from .simulation.beat_plan import BeatPlan
    from .simulation.budget import BudgetGuard, usual_cost
    from .simulation.orchestrator import SimulationOrchestrator

    checkpoint: dict = {}
    if resume:
        if town:
            raise typer.BadParameter(
                "a run goes on with the towns it was started with; leave out --town"
            )
        try:
            checkpoint = SimulationOrchestrator.load_checkpoint(runs_root() / resume)
        except (OSError, ValueError) as exc:
            raise typer.BadParameter(str(exc)) from exc

    scenario_id = (
        scenario or checkpoint.get("scenario_id") or os.environ.get("SCENARIO", "nj11-2026")
    )
    sc = load_scenario_with_fallback(scenario_id)
    llm = create_provider(max_concurrent=10)
    bus = EventBus()
    orch = SimulationOrchestrator(anthropic_client=llm, event_bus=bus, scenario=sc)

    chosen_preset = preset or ("campaign" if sc.campaign is not None else "quick")
    if chosen_preset not in sc.presets:
        raise typer.BadParameter(
            f"scenario {sc.id!r} has presets {sc.presets}, not {chosen_preset!r}"
        )
    try:
        plan = (
            BeatPlan.go_on(sc, checkpoint, rounds)
            if checkpoint
            else BeatPlan.choose(
                sc, chosen_preset, days=days, until_election=until_election, rounds=rounds
            )
        )
    except ValueError as exc:
        raise typer.BadParameter(str(exc)) from exc

    playing = [town] if town in orch.agent_states else list(orch.agent_states)
    if checkpoint:
        playing = checkpoint.get("towns") or list(checkpoint["agent_states"])
    residents = [a for t in playing for a in orch.agent_states[t]]
    voices = sum(a.definition.tier == "voice" for a in residents)
    usage0 = llm.get_usage_report()
    provider_name = usage0.get("provider", "?")
    typer.echo(f"Scenario: {sc.id} — {sc.title}")
    typer.echo(
        f"Provider: {provider_name} | {len(residents)} residents, {voices} of them written voices | "
        f"towns: {', '.join(playing)}"
    )
    beats = plan.beats
    plan_days = sorted({r.day for r in beats if r.day is not None})
    typer.echo(
        f"Preset: {plan.preset} | {len(beats)} rounds"
        + (f" over {len(plan_days)} days ({beats[0].date} → {beats[-1].date})" if plan_days else "")
    )
    if checkpoint:
        typer.echo(f"Resuming {resume} from day {checkpoint['day']}: {len(plan.left)} rounds to go")

    # Paid providers confirm a campaign's rough cost first. The mock, the
    # subscription CLI and a model on this machine bill nothing at the margin.
    if plan.preset == "campaign" and not BudgetGuard(budget, llm).free and not yes:
        # Only the written voices ever reach the model; the neighbors cost nothing.
        calls = round(sum(orch.planned_calls(spec, playing) for spec in plan.left))
        each = usual_cost(usage0.get("default_model"))
        typer.echo(f"Estimated {calls} model calls ≈ ${calls * each:.2f} at ~${each:.3f}/call.")
        if budget is None:
            typer.confirm("Continue?", abort=True)
        else:
            typer.echo(f"Budget guard armed at ${budget:.2f}.")

    async def _on_round_started(e):
        where = f" [{e.town}]" if getattr(e, "town", None) else ""
        typer.echo(f"  round {e.round}/{e.total_rounds - 1}{where} started")

    async def _on_round_ended(e):
        where = f" [{e.town}]" if getattr(e, "town", None) else ""
        typer.echo(f"  round {e.round}{where} done")

    async def _on_news(e):
        typer.echo(f"  news: {e.headline}")

    bus.subscribe("round_started", _on_round_started)
    bus.subscribe("round_ended", _on_round_ended)
    bus.subscribe("news_injected", _on_news)

    run_kwargs = dict(
        preset=chosen_preset, days=days, until_election=until_election, budget_usd=budget
    )
    if town:
        summary = asyncio.run(orch.run_single_town(town, rounds, **run_kwargs))
    else:
        district = asyncio.run(
            orch.run_full_simulation(rounds, resume=checkpoint or None, **run_kwargs)
        )
    if orch.stopped_reason and not orch.stopped_at:
        typer.echo(
            f"${orch.budget.limit:.2f} does not cover the first beat. Nothing was played.", err=True
        )
        raise typer.Exit(code=1)
    if town:
        typer.echo(
            f"\n{town}: {summary.total_conversations} conversations, "
            f"distribution {summary.opinion_distribution}"
        )
    else:
        label = sc.option_label.get
        stands = ", ".join(
            f"{label(k, k)} {v:g}%"
            for k, v in district.prediction.items()
            if v or k in sc.option_ids
        )
        typer.echo(f"\nWhere residents stand: {stands}")
        election = district.election or {}
        count = election.get("district") or {}
        if election.get("mode") == "ballots" and any(count["tally"].values()):
            ballots = ", ".join(f"{label(k, k)} {n}" for k, n in count["tally"].items())
            ahead = f"{label(count['winner'], count['winner'])} won" if count["winner"] else "a tie"
            typer.echo(f"The count: {ballots} ({ahead}, {count['turnout']:.0%} of residents voted)")
    if orch.stopped_reason:
        typer.echo(f"Stopped early: {orch.stopped_reason} at {orch.stopped_at}")
    if orch.stopped_reason == "signed_out":
        typer.echo("Run `claude` and sign in, then go on with --resume and the run's id.")
    if demo_out:
        asyncio.run(orch.save_cache(demo_out))
        typer.echo(f"Demo cache written to: {demo_out}")

    usage = llm.get_usage_report()
    typer.echo(
        f"Cost: ${usage.get('total_cost', 0):.4f} across {usage.get('total_calls', 0)} calls"
    )
    if orch.last_recap:
        typer.echo("\n" + orch.last_recap)
    if orch.last_run_dir:
        typer.echo(f"\nRun saved to: {orch.last_run_dir}")


@app.command("new-neighbors")
def new_neighbors(
    scenario: str = typer.Argument(..., help="Scenario id, e.g. nj11-2026."),
    seed: int = typer.Option(7, help="Generator seed (the same seed writes the same file)."),
    per_town: int = typer.Option(None, "--per-town", help="Override the population-scaled count."),
    force: bool = typer.Option(False, "--force", help="Overwrite existing _neighbors.json files."),
):
    """Generate each town's background population (agents/<town>/_neighbors.json).

    With --force whoever lived there before is gone, and so are their looks in
    cast.json. A package that would not load with the new ones is left as it was."""
    from .community.neighbors import write_neighbors
    from .core.scenario import load_scenario_with_fallback

    sc = load_scenario_with_fallback(scenario)
    try:
        paths = write_neighbors(sc, seed=seed, per_town=per_town, force=force)
    except FileExistsError as exc:
        raise typer.BadParameter(str(exc)) from exc
    except Exception as exc:
        typer.echo(
            f"Nothing was changed. With new neighbors the package would not load: {exc}", err=True
        )
        raise typer.Exit(code=1) from exc
    for path in paths:
        typer.echo(f"wrote {path}")
    if any(path.name == "cast.json" for path in paths):
        typer.echo(
            "cast.json no longer describes the neighbors who are gone. The new ones have an "
            "ordinary look until you write them one."
        )
    typer.echo(
        "Neighbors are fictional composites; review the files, then commit them with the scenario."
    )


@app.command()
def replay(
    run_id: str = typer.Option(None, "--run-id", help="Replay a persisted runs/<run_id>."),
    demo: bool = typer.Option(False, "--demo", help="Replay the active scenario's demo cache."),
    scenario: str = typer.Option(None, help="Scenario id for --demo (default: SCENARIO env)."),
    speed: float = typer.Option(10.0, help="Playback speed multiplier."),
):
    """Replay a cached run to the terminal (speech, opinions, rounds)."""
    from .core.artifacts import (
        LEGACY_ARTIFACT_MESSAGE,
        ArtifactFormatError,
        ArtifactPrivacyError,
    )
    from .core.event_bus import EventBus
    from .simulation.replay import replay as replay_events

    if run_id:
        from .routes.runs import resolve_run_dir

        run_dir = resolve_run_dir(run_id)
        path = run_dir / "events.json" if run_dir is not None else None
    elif demo:
        from .core.scenario import load_scenario_with_fallback

        scenario_id = scenario or os.environ.get("SCENARIO", "nj11-2026")
        path = load_scenario_with_fallback(scenario_id).demo_cache_path
    else:
        typer.echo("Pass --run-id <id> or --demo (see `township run` / /api/runs).", err=True)
        raise typer.Exit(code=2)

    if path is None or not path.is_file():
        typer.echo("No replayable events found.", err=True)
        raise typer.Exit(code=1)

    def _fmt(e) -> str | None:
        t = getattr(e, "type", "")
        if t == "round_started":
            return f"── Round {e.round} ──"
        if t == "agent_speech":
            return f"{e.agent_name}: {e.text[:100]}"
        if t == "opinion_changed":
            old = e.old_opinion.candidate if e.old_opinion else "no recorded stance"
            return f"* {e.agent_name} now leans {e.new_opinion.candidate} (was {old})"
        if t == "news_injected":
            return f"NEWS: {e.headline}"
        if t == "simulation_ended":
            return "── Simulation ended ──"
        return None

    bus = EventBus()

    async def _printer(e):
        line = _fmt(e)
        if line:
            typer.echo(line)

    bus.subscribe("*", _printer)
    try:
        asyncio.run(replay_events(bus, str(path), speed))
    except ArtifactPrivacyError as exc:
        typer.echo(LEGACY_ARTIFACT_MESSAGE, err=True)
        raise typer.Exit(code=1) from exc
    except (ArtifactFormatError, json.JSONDecodeError, OSError) as exc:
        typer.echo("Replay artifact is invalid or unreadable.", err=True)
        raise typer.Exit(code=1) from exc


@app.command()
def scenarios():
    """List every scenario package, and check how evenly each treats its options."""
    from .core.scenario import load_scenario, scenario_search_roots

    by_id: dict[str, Path] = {}
    for root in scenario_search_roots():
        if not root.is_dir():
            continue
        for path in sorted(root.iterdir()):
            if (path / "scenario.json").is_file():
                by_id.setdefault(path.name, path)
    found = [by_id[scenario_id] for scenario_id in sorted(by_id)]
    if not found:
        typer.echo("No scenarios found.")
        raise typer.Exit(code=1)
    for path in found:
        try:
            sc = load_scenario(path)
            report = _evenness(sc)
        except Exception as e:
            typer.echo(f"{path.name:<20} INVALID: {e}")
            continue
        people = [d for residents in sc.agents.values() for d in residents]
        voices = sum(d.tier == "voice" for d in people)
        typer.echo(
            f"{sc.id:<20} {sc.title}: {len(sc.towns)} towns, {len(people)} residents "
            f"({voices} written voices), {sc.total_rounds} rounds"
        )
        for line in report:
            typer.echo(f"{'':<20} {line}")


def _evenness(sc) -> list[str]:
    """What the package itself hands each option, before anyone says a word:
    how many reasons for and against, and which way its headlines push."""
    from .simulation.arguments import ArgumentLibrary, balance, headline_push, imbalances
    from .simulation.influence import InfluenceModel

    library = ArgumentLibrary(sc, InfluenceModel(sc))
    counts = ", ".join(
        f"{sc.option_label[option]} {row['for']} for and {row['against']} against"
        for option, row in balance(library).items()
    )
    lines = [f"Reasons: {counts}"]
    for preset in sc.presets:
        push = headline_push(sc, sc.plan_for(preset))
        if any(push.values()):
            told = ", ".join(f"{sc.option_label[o]} {n:+.2f}" for o, n in push.items())
            lines.append(f"Headlines ({preset}): {told}")
    return [*lines, *(f"Uneven {problem}" for problem in imbalances(library))]


@app.command("new-scenario")
def new_scenario(
    scenario_id: str = typer.Argument(..., help="New scenario id (lowercase, hyphens)."),
    dest: Path = _DEST_DIR_OPTION,
):
    """Scaffold a minimal scenario package that loads and lints out of the box."""
    from .scaffold import write_scenario

    root = dest or _authoring_scenarios_dir()
    try:
        target = _scenario_child(root, scenario_id)
    except ValueError as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(code=2) from exc
    if target.exists():
        typer.echo(f"{target} already exists — refusing to overwrite.", err=True)
        raise typer.Exit(code=1)

    write_scenario(target, scenario_id)

    # Prove the scaffold actually loads before declaring success.
    from .core.scenario import load_scenario

    sc = load_scenario(target)
    typer.echo(f"Created scenario {sc.id!r} at {target}")
    typer.echo(
        "Next: edit scenario.json, add towns/, write the reasons in options/ "
        "and the personas in agents/<town>/."
    )
    typer.echo(f"Try it: township run --scenario {scenario_id} --provider mock")


@app.command("new-agent")
def new_agent(
    scenario_id: str = typer.Argument(..., help="Existing scenario id."),
    town: str = typer.Argument(..., help="Town directory the agent lives in."),
    name: str = typer.Option(..., "--name", help='Display name, e.g. "Jane Doe".'),
    dest: Path = _DEST_DIR_OPTION,
):
    """Add a persona skeleton with valid frontmatter for the scenario's stances."""
    from .core.agent_loader import agent_id_from_name
    from .core.scenario import load_scenario
    from .scaffold import persona_md, publish_new_text

    root = dest or _authoring_scenarios_dir()
    try:
        scenario_dir = _scenario_child(root, scenario_id)
    except ValueError as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(code=2) from exc
    if not (scenario_dir / "scenario.json").is_file():
        typer.echo(f"No scenario at {scenario_dir}", err=True)
        raise typer.Exit(code=1)
    sc = load_scenario(scenario_dir)
    if town not in sc.towns:
        typer.echo(f"Unknown town {town!r} — towns: {', '.join(sc.town_ids)}", err=True)
        raise typer.Exit(code=1)

    try:
        new_agent_id = agent_id_from_name(name)
        existing_ids = {
            agent_id_from_name(definition.name)
            for definitions in sc.agents.values()
            for definition in definitions
        }
        if new_agent_id in existing_ids:
            raise ValueError(f"resident id {new_agent_id!r} already exists in this scenario")
        agents_dir = _direct_child(scenario_dir, "agents", label="scenario agents directory")
        town_dir = _direct_child(agents_dir, town, label="agent town directory")
        path = _direct_child(town_dir, f"{_slug(name)}.md", label="agent file")
    except ValueError as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(code=2) from exc
    if path.exists():
        typer.echo(f"{path} already exists — refusing to overwrite.", err=True)
        raise typer.Exit(code=1)
    path.parent.mkdir(parents=True, exist_ok=True)

    landmarks = [lm.get("name") for lm in sc.towns[town].get("landmarks", []) if lm.get("name")]
    body = persona_md(
        name,
        town,
        sc.undecided_id,
        f"A resident of {town} with a view worth hearing.",
        "Resident",
        stops=(landmarks[0], landmarks[min(1, len(landmarks) - 1)])
        if landmarks
        else ("Town Center", "Town Center"),
    )
    try:
        publish_new_text(path, body)
        load_scenario(scenario_dir)
    except FileExistsError as exc:
        typer.echo(f"{path} already exists — refusing to overwrite.", err=True)
        raise typer.Exit(code=1) from exc
    except Exception as exc:
        path.unlink(missing_ok=True)
        typer.echo(f"Could not create a valid resident: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    typer.echo(f"Created {path}")
    typer.echo(f"Valid stances for initial_lean: {', '.join(sc.valid_stance_ids)}")
    if (scenario_dir / "cast.json").is_file():
        typer.echo(
            f"Say what they look like in {scenario_dir / 'cast.json'}, under {new_agent_id!r}. "
            "Until then they have an ordinary look."
        )


if __name__ == "__main__":
    app()
