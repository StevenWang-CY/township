# AGENTS.md — Township

The same text as [CLAUDE.md](CLAUDE.md), for tools that look for this name. Change the
two together.

Township is a civic deliberation engine: AI residents deliberate elections and policy
questions in a living pixel town. A FastAPI backend runs multi-round simulations
(phases: seed → converse → news → opinion → decide) and streams events over WebSocket
to a React + Phaser 3 frontend. Everything domain-specific — towns, personas, options,
news beats — lives in a *scenario package* under `scenarios/<id>/`, never in code.
LLM calls go through a provider abstraction (`backend/providers/`) that includes a
deterministic zero-key mock, so a fresh clone runs end to end with no credentials.
After a simulation finishes, the engine best-effort persists a versioned public
event log and summary under `runs/<run_id>/` (gitignored), plus a narrative recap
when recap generation succeeds; completed artifacts are served via `/api/runs`.

## Key directories

| Path | What lives there |
|------|------------------|
| `backend/core/` | The scenario loader (`scenario.py`); a resident as their author wrote them (`persona.py`) and as the run has made them (`state.py`); event types (`types.py`) and wire DTOs (`wire.py`); how names, places and numbers read in a sentence (`names.py`, `places.py`, `numbers.py`); event bus; atomic JSON persistence (`storage.py`) |
| `backend/simulation/` | **The run:** `orchestrator.py` (every town, beat by beat), `round_manager.py` (one town's beat), `beat_plan.py` (which beats a run has), `calendar.py` (campaign → beats), `presence.py` (who is in which town), `run_record.py` (event log, day rollups, checkpoints + resume). **Talk:** `encounters.py` (who meets), `exchange.py` (the moves of a talk), `talk.py` and `closing.py` (the one stage every talk goes through), `words.py` and `accounts.py` (what people say). **Minds:** `arguments.py` and `persuasion.py` (reasons and how they land), `influence.py` (the ledger every change of mind cites), `attribution.py` (checks the citations), `threads.py` (questions, errands, quarrels). `constants.py` holds every number, with a reason. Also `gods_view.py` (What if), `recap.py`, `replay.py`, `budget.py`. The rules are in `docs/architecture.md` |
| `backend/community/` | The neighbors tier: `neighbors.py` generates each town's background residents (`township new-neighbors`, output committed as `scenarios/<id>/agents/<town>/_neighbors.json`, never generated at load); `grammar.py` (inside a talk) and `remarks.py` (everywhere else) are their phrase book, which names no option, town or issue; `defaults.json` holds the generic pools |
| `backend/providers/` | `base.py` interface, `factory.py` selection, bedrock / anthropic / claude-cli / openai-compat backends, and the mock (`mock.py`; `mock_chat.py` answers a visitor) |
| `backend/routes/` | REST routers: simulation, chat, gods_view, scenario, towns, journal, runs, transcribe, tts (`/ws` is in `backend/main.py`) |
| `backend/cli.py` | The `township` CLI (Typer): serve, run, replay, scenarios, new-scenario, new-agent, new-neighbors |
| `scenarios/<id>/` | `scenario.json`, `towns/*.json`, `options/*.json` (with the `arguments` people give), `agents/<town>/*.md` (voices) + `agents/<town>/_neighbors.json` (generated neighbors), `cast.json` (what everyone looks like), `community.json` (per-town lean/name mixes), `context/*.json`, `god-scenarios.json` (What if presets), `demo/` (recordings, the story cut from each, `notes.json`) |
| `frontend/src/game/` | Phaser. `TownScene.ts` conducts, `StageDriver.ts` acts out the record, `host.ts` keeps one game for the whole visit; `AgentSprite.ts`, `NavGrid.ts` (A* on the pavement), `Spots.ts` (where residents stand), `CivicLayer.ts` (election dressing), `TrafficLayer.ts`, `SceneAmbience.ts`. `town/`: the map, who is where (`Residents.ts`), how a talk is played (`Staging.ts`, `formation.ts`, `scout.ts`), the camera (`Director.ts`, `CameraRig.ts`), light, weather, the train (`Railroad.ts`), polling day. `people/`: residents painted in code, with their gait, poses and hands |
| `frontend/src/components/` | The pages. `town/`: the page beside the picture, and the words over it. `person/`: one resident, and talking with them. `atlas/`: the map of the district, and travel. `dashboard/`: the ledger, with `live/` (the desk a run is started from) and `whatif/` (the What if page, served at `/gods-view`) |
| `frontend/src/hooks/`, `lib/`, `demo/` | `useWebSocket.ts` (the one reducer, for a live run and a recorded one); `lib/story/` (cuts a recording into a story per town), `lib/sound/` (the town's sound, synthesized), pure helpers (`stance`, `election`, `calendar`, `attribution`, `selectors`, `townState`); `demo/engine.ts` (plays a recording), `score.ts` (when each event happens on screen), `seek.ts` (checkpoints) |
| `scripts/mapgen/` | The town art kit (`kit/`, painted in Python at 16 texels to a meter), the town layouts, and everything that builds maps, previews and the atlas. Start with its README. |
| `scripts/social_report.py` | Plays seeded campaigns of both scenarios offline and holds how people meet, talk and change their minds to ranges. A constant that takes a number out of its range does not ship |
| `tests/` | Backend contract tests — the whole suite runs offline, no credentials needed |

## Commands

- `make install` — the backend with its dev extras (`uv sync`, or `pip install -e ".[dev]"` without uv) + frontend `npm ci`; also installs the `township` CLI
- `make dev` — backend on :8001 + Vite on :5173; `make dev-backend` / `make dev-frontend` for one side
- `make test` — `pytest -q`, the frontend's script and unit tests, and `npx tsc --noEmit`; no API keys needed
- `make social` — `scripts/social_report.py`, about a minute and a half; run it after touching `constants.py`, the engine, or a scenario's arguments and headlines
- `make lint` / `make format` — ruff over `backend` and `tests` (`lint` also runs ESLint over the frontend)
- `make maps` — regenerate the tilesets, every town's map and pictures, the atlases, and the frontend tile metadata (`windowGids.json`, `stampDefs.json`, `seasons.json`, `roadGids.json`) after touching `scripts/mapgen/` or a town's landmarks
- `make demo` — zero-key server via the mock provider; then `make sim` starts a run (`TOWN=dover` for one town)
- `township run --provider mock` — headless simulation, printing the recap and run directory when available; `--preset campaign --days 21` runs the calendar (`--until-election`, `--budget`, `--resume <run_id>`, `--demo-out <file>` to record a demo feed); `township replay --run-id <id>` replays a persisted run; `township new-scenario <id>` / `new-agent` scaffold packages and personas; `township new-neighbors <id>` regenerates a scenario's committed neighbors
- `make demo-cache SCENARIO=… DAYS=… PROVIDER=claude-cli` — record a campaign as a demo feed and cut its stories (`cd frontend && npm run story -- <id>` cuts them again after a change to `demo/notes.json`)
- `TOWNSHIP_BEAT_PAUSE_S` is the least a beat of an API-started run lasts at 1× (6 s); a live beat lasts long enough to hear its longest conversation. The CLI and tests use 0, which turns pacing off
- `LLM_PROVIDER=mock` forces the deterministic mock anywhere (valid values: bedrock, anthropic, claude-cli, openai, openrouter, ollama, lmstudio, mock); unset, the factory auto-detects from whichever API key is present, then from an installed `claude` CLI (`claude-cli` — your Claude subscription, the project's real provider; `TOWNSHIP_NO_CLI_AUTODETECT=1` skips it, as the test suite does), and falls back to mock — loudly
- `SCENARIO=<id>` selects the scenario package (default `nj11-2026`; `millbrook-budget` also ships)

## Invariants — do not break

1. **Wire contract.** Event `type` literals in `backend/core/types.py` and the DTO shapes in `backend/core/wire.py` must match `frontend/src/types/messages.ts` and the `useWebSocket` reducer. `tests/test_wire_contract.py` guards this — never rename an event field casually; change both sides together and run the test.
2. **Scenario data lives in `scenarios/`, not code.** If you find yourself hardcoding a candidate, town, or news beat inside `backend/`, stop and put it in the scenario package instead.
3. **Secrets only via env** (`ANTHROPIC_API_KEY`, `AWS_BEARER_TOKEN_BEDROCK`, `OPENAI_API_KEY`, …). Never commit a key or write one into a tracked file.

## More docs

`docs/README.md` indexes the documentation; `docs/scenario-format.md` specifies the
scenario package format. Read `RESPONSIBLE_USE.md` before changing anything
election-facing — the simulation-not-a-poll disclaimer ships with the product.
