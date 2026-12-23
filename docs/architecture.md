# Architecture

Township is a pipeline with one direction of truth: a **scenario package** (data) drives a **simulation engine** (Python), which emits a **typed event stream** that a **React + Phaser frontend** renders. Deliberation semantics come from the package — swap the scenario directory and the same engine handles a town budget instead of a congressional race. A town may explicitly select scenario-namespaced Tiled art in its own JSON; without that metadata the same landmark payload drives the procedural renderer. Everything below is grounded in the actual modules; file paths are given so you can read the source next to this page.

```mermaid
flowchart TB
    subgraph pkg["scenarios/&lt;id&gt;/ — the scenario package"]
        SJ["scenario.json<br/>towns/ · options/ · agents/ · context/"]
    end

    SJ -->|"load_scenario()<br/>backend/core/scenario.py"| ORCH

    subgraph backend["Backend — FastAPI (backend/main.py)"]
        ORCH["SimulationOrchestrator<br/>backend/simulation/orchestrator.py<br/>(all towns in parallel)"]
        RM["RoundManager per town<br/>backend/simulation/round_manager.py<br/>seed → converse → news → opinion → decide"]
        TOOLS["Typed tools<br/>Discuss · FormOpinion · ReactToNews<br/>backend/tools/schemas.py"]
        PROV["Provider layer — backend/providers/<br/>bedrock | anthropic | claude-cli | openai-compat | mock"]
        EV["Typed SimulationEvent union<br/>backend/core/types.py"]
        BUS["EventBus<br/>backend/core/event_bus.py"]
        RUNS[("Event logs<br/>data/simulation_cache.json<br/>runs/&lt;run_id&gt;/ · scenarios/&lt;id&gt;/demo/")]
        REPLAY["replay()<br/>backend/simulation/replay.py"]
    end

    ORCH --> RM
    RM --> TOOLS
    TOOLS <--> PROV
    RM --> EV
    ORCH --> EV
    EV --> BUS
    BUS --> RUNS
    RUNS --> REPLAY
    REPLAY --> BUS

    BUS -->|"WebSocket /ws<br/>JSON, one event per message"| RED

    subgraph frontend["Frontend — React + Vite"]
        RED["One reducer, live or recorded<br/>frontend/src/hooks/useWebSocket.ts"]
        PHASER["The town, acted out<br/>frontend/src/game/"]
        DASH["Town page · map · ledger · What if<br/>frontend/src/components/"]
    end

    RED --> PHASER
    RED --> DASH
```

Two things to notice. First, live simulation transitions reach the frontend through
the same event stream used by replay, which is why a replayed run is
indistinguishable from a live one. REST supplies bootstrap vocabulary and explicit
snapshots such as the town roster; it does not bypass the event stream with hidden
simulation transitions. Second, every module that wants to announce a transition
publishes an event through `EventBus`.

## Component tour

**Scenario loader — `backend/core/scenario.py`.** Validates `scenario.json` against the Pydantic `ScenarioConfig`, loads towns, per-option rich data, `context/` extras, What if presets, and the persona roster, and cross-checks everything (contiguous round plan, known news ids, persona stances/relationships/goals, town references, safe package paths). Malformed JSON and invalid known context shapes fail the package load; they are never skipped. Optional town-map metadata must point exactly to `assets/maps/<scenario>/<town>.tmj` and its namespaced preview. The runtime `Scenario` object is the single source of truth the rest of the engine queries — stance ids, colors, labels, prompt context blocks, and `build_full_context()`, the seed-round briefing. `validate_stance()` keeps a stance that is not on the roster off the wire. The full package spec is in [scenario-format.md](scenario-format.md).

**Orchestrator — `backend/simulation/orchestrator.py`.** `SimulationOrchestrator` owns runtime state: one `AgentState` list per town (`backend/core/state.py`), built from the scenario's persona definitions (`backend/core/persona.py`). `run_full_simulation()` announces the roster (`simulation_started`) and walks the plan (`beat_plan.py` settles which beats those are): for each beat it sets the weather, asks `presence.py` which town everybody is in, and lets every town play the beat at once through its own `RoundManager`, a phase at a time. Every town finishes a phase before any begins the next, and the beat before any begins another, so nobody is ever a day ahead of the town they are visiting, and nobody anywhere is asked where they stand until the last talk of the hour is over, their own in the next town included. When the beats are done `district.py` adds the towns up into a `DistrictSummary`, `simulation_ended` goes out, and `run_record.py` writes everything down without making a paperwork failure retroactively fail the deliberation (see [Runs, recap, replay](#runs-recap-and-replay)). The What if page (`gods_view.py`; the code calls it God's View) puts a development to every resident: neighbors take it through the ledger, voices are asked with `ReactToNews`, and whoever is actually moved says where they stand again. Simulation, replay and injection share one admission reservation (`admission.py`), so their mutations and event histories cannot overlap. A replay is only a show, and ends when one of the others is asked for.

**RoundManager — `backend/simulation/round_manager.py`.** One per town. It dispatches a beat's phases in order: `seed` (`opinions.py`: where everyone starts), `converse` (`encounters.py` finds who meets, `talk.py` plays it), `news` (`news.py`), `opinion` and `reflect` (`opinions.py`: a read-out that cites its causes), `decide` / `vote` and `results` (`polls.py`), and `aftermath`. Written voices call the model; neighbors take every phase through the ledger and a phrase book, and never reach one. A provider error marks the resident `ERROR` rather than minting a confident fake opinion. It costs them the rest of that hour: they are back for the next beat, and somebody who could not be reached at the very start starts then. A talk that broke off is closed on what was said in it, whatever had been planned. What the parts share (the scenario, the minds bound to it, the seeded dice, the way to the model) is a `Context` (`context.py`). See [The social model](#the-social-model).

**Tool schemas — `backend/tools/schemas.py`.** A voice never free-associates a decision; it calls a typed tool. `build_tools(scenario)` produces the per-scenario registry: `Discuss` (response, sentiment, key takeaway, gesture), `FormOpinion` (whose `candidate` enum *is* the scenario's stance roster, cut down at a read-out to what that resident may state), `ReactToNews` (emotional response, impact on stance), and the scenario-independent `ClassifyInteraction` used by player chat to adjust trust. No provider promises that its model kept to the form, so `read_answer()` reads what comes back field by field, by the same schema. A listed word in capitals, a number in quotes and an option called by its name are taken for what they are. A word that is not on the list, a null or a field nobody asked for is left out, and there the engine says what it would have said itself. Nobody is lost over an answer: no resident, no talk and no town.

**Provider layer — `backend/providers/`.** `base.py` defines the narrow `LLMProvider` protocol every backend satisfies: `call_agent(system_prompt, messages, tools, max_tokens, model) -> {text, tool_use, tokens, cost, stop_reason}`, plus usage reporting. `factory.py` selects the implementation: explicit `LLM_PROVIDER` wins; otherwise auto-detect from whichever credential is present (`ANTHROPIC_API_KEY` → anthropic, `AWS_BEARER_TOKEN_BEDROCK` → bedrock, `OPENAI_API_KEY` → openai, `OPENROUTER_API_KEY` → openrouter), then from a `claude` CLI on PATH (→ claude-cli; `TOWNSHIP_NO_CLI_AUTODETECT=1` skips this step, and the test suite sets it); with neither it falls back — loudly — to the deterministic mock, so a fresh clone runs the whole pipeline offline. `claude_cli.py` is the project's real provider: Claude through the user's Claude subscription instead of an API key, one `claude -p --output-format json` subprocess per call, with the system prompt on `--system-prompt`, the rendered transcript on stdin, and the chosen tool's input schema on `--json-schema`, so the CLI's `structured_output` becomes the tool call. Transient failures retry with 2/15/60 s backoff, usage-limit messages pause the provider (`status()` reports `paused`/`until`), `cost` stays 0.0 with the CLI's API-equivalent price kept as `equivalent_cost_usd`, and the default fan-out is four concurrent processes. Errors come back as a `stop_reason: "error"` dict, never an exception, so one flaky call degrades one agent instead of a run.

**EventBus — `backend/core/event_bus.py`.** A small async pub/sub hub. `publish()` appends to a capped 5,000-event diagnostic tail, notifies typed and wildcard subscribers, and forwards the JSON-serialized event to every registered WebSocket. Separately, it retains the complete current/latest run from `simulation_started`, and a resumed run from its first beginning (`recall()`); subscribing a socket atomically replays that history before live delivery, so a late join cannot miss the roster or arrive half-hydrated. The orchestrator's unbounded per-run recorder—not the diagnostic tail—is the persistence source. Per-socket locks preserve order and prevent a publish racing hydration from arriving twice; dead sockets are pruned on send failure. The `/ws` endpoint in `backend/main.py` checks browser origins against `ALLOWED_ORIGINS`, then subscribes the socket and runs a ping/pong keepalive loop; native clients without an `Origin` header remain supported.

**Wire DTOs — `backend/core/wire.py`.** Converters from internal Pydantic models to the exact dict shapes the frontend's TypeScript interfaces expect (`agent_state_to_wire`, `town_summary_to_wire`, `district_summary_to_wire`, ...). This is the single place the wire shape is defined on the backend; if the frontend interface changes, these converters change — not the internal types.

**Routes — `backend/routes/`.** `scenario.py` (the bootstrap payload: question, options, the issues people argue about, towns, colors, map metadata), `simulation.py` (start/status/results/agents, the transport of a live run, replay, latest recap), `runs.py` (list/inspect/export persisted runs), `towns.py` (validated town JSON served so backend and Phaser share coordinates), `chat.py` (live in-character chat with a resident, with private trust tracking and the last few lines of the conversation, which the page sends along), `gods_view.py` (what the What if page puts to a town, and its curated presets), `journal.py`, `transcribe.py`, `tts.py`. `backend/main.py` wires them up, owns the singletons (`EventBus`, provider, `Scenario`, orchestrator) on `app.state`, and serves the built frontend at `/` when `frontend/dist` exists.

**CLI — `backend/cli.py`.** The `township` command (installed by `make install` via `pyproject.toml`): `serve` (uvicorn with `SCENARIO`/`LLM_PROVIDER` set for you), `run` (headless simulation: per-round progress, where residents stand, the count, the recap, and the run directory), `replay` (a persisted run or a scenario's demo cache, rendered to the terminal), `scenarios` (list and health-check every package, and report how evenly each one treats its options: reasons for and against, and which way its headlines push), `new-neighbors` (each town's background residents, `backend/community/neighbors.py`), and the `new-scenario` / `new-agent` scaffolds (`backend/scaffold.py`).

**Frontend: the record.** `LiveFeed` in `frontend/src/hooks/useWebSocket.ts` holds the one socket (it tries again after 3 s) and folds every public event into one pure reducer: who is in which town, what they said to each other, the headlines, the ballots, and each resident's opinions with what moved them. What happened before the page was opened is taken in quietly and announced as a jump to now. A recording goes through the identical reducer: `demo/engine.ts` plays it, `demo/score.ts` says when each event happens on screen, and `demo/seek.ts` keeps snapshots so that a seek is quick and exact. Components read either one through `context/WebSocketContext.tsx` and hear about changes at most ten times a second, while the stage gets each event as it happens. `context/ScenarioContext.tsx` fetches `GET /api/scenario` once and gives every component the option colors and labels, the towns, and `decision_kind`-aware wording. Capability-protected relationships travel only in the initiating chat response and are synchronized locally by `useRelationships`; journals use the same browser capability.

**Frontend: the town — `frontend/src/game/`.** One Phaser game lasts the whole visit (`host.ts`). It is fetched apart from the page around it (`stage.ts`), so a town's title page can be read while the engine is still on its way, and `components/atlas/ahead.ts` brings in the map and the other pages while a town plays. `StageDriver.ts` turns the record into things people do: which talk gets the stage, who only murmurs, and, after a jump, everything set again from the state alone. `TownScene.ts` conducts, and each part of the town is a module of its own in `game/town/`: `TownMap` (authored art when the town declares its scenario-qualified `.tmj`, otherwise a small town drawn from its landmarks by `plainTown.ts`), `Residents` (who stands where, and what they do there), `Staging` with `formation` and `scout` (how a conversation is played, and on which spot), `Crowd` (room for each other on one pavement), `Director` and `CameraRig`, `TownLight`, `Weather`, `PollingDay`, and `Railroad`, which runs the train wherever a map has coaches standing at a platform. `game/people/` paints every resident in code, from the scenario's `cast.json` or a look derived from their age and work, and gives them a gait, poses, and hands that keep time with what they say. `CivicLayer.ts` dresses the town for the vote from one derived environment (`lib/election.ts`): signs and banners take color once opinions are public, the notice board pins the headlines, the polls open, the bunting goes up. [design-language.md](design-language.md) says why it all looks the way it does.

**How people get about.** Residents walk A* routes over a nav grid built from the map's collision layer and ground kinds (`NavGrid.ts`): sidewalks, paths, parking lots and painted crossings are cheap, open asphalt is dear, and street furniture never pads a pavement cell shut, so they cross where the paint is. Every shipped town passes a pavement audit (each door, standing spot and edge portal reaches every other without touching the street), which `e2e/crowd.spec.ts` asserts. They stop at doors, benches and tables rather than at geometric centers (`Spots.ts`), and nobody speaks until everyone in the talk has arrived.

**Frontend: the pages — `frontend/src/components/`.** The canvas draws no words. Speech, names and places are set in real type over it (`town/wordLayer.ts`), and the page beside the picture tells the same story, so either one is enough: `town/` is that page, `person/` one resident's page and the talk with them, `atlas/` the map of the district, `dashboard/` the ledger, with `dashboard/live/` for running a simulation and `dashboard/whatif/` for the What if page. `lib/story/` cuts a recording into a story per town (see [Demo feeds](#demo-feeds)), and `lib/sound/` synthesizes everything the town sounds like.

**Private player state.** Township has no account system, so a random browser-held capability authorizes one `user_id`; only its SHA-256 digest is stored. A first binding is persisted before a relationship or journal can be created, and each private mutation is atomically durable before the endpoint acknowledges success. Capability, relationship, and journal files are validated strictly at startup. Corruption or a required write/migration failure locks the entire private subsystem closed. Upgrade records that lack a capability binding have no defensible owner, so startup removes them from the active store and writes a server-local `*.legacy-unbound.json` quarantine that no route reads.

## The wire contract

Every event is a Pydantic model in `backend/core/types.py` with a `Literal` `type` field, unioned as `SimulationEvent`. The frontend mirrors the union in `frontend/src/types/messages.ts` and consumes it in the `useWebSocket` reducer. All events flow backend → frontend over `/ws`, one JSON object per message.

| Event `type` | Published by | One line |
|---|---|---|
| `simulation_started` | orchestrator | A run begins — carries the full agent roster (wire `AgentState` dicts) and town list; the reducer rebuilds its agent map from it |
| `round_started` | RoundManager | A town enters round *N* of *M* |
| `world_clock_tick` | RoundManager | The round's hour (`hour`, `minute`): the time and the light on screen |
| `agent_moved` | orchestrator, RoundManager, talk stage | A resident walks to a landmark, or crosses into another town; `x`/`y` say where that is on the map |
| `conversation_started` | talk stage | Two to four people begin to talk: who and in what role, why they met (a caption of at most 84 characters), what it turns on |
| `agent_speech` | talk stage, news, polls | One line, whole, with its sentiment and gesture, whom it is said to, its place in the talk, what it does (`move`) and the argument it carries |
| `conversation_ended` | talk stage | How it went in one line, what it did to each person, what they took away, and the unfinished business it opened or closed |
| `news_injected` | news | A headline reaches a town; on the morning after, the count does |
| `news_reaction` | news | One voice's structured reaction (emotion, impact on stance, their words) |
| `opinion_changed` | opinions, What if | Old vs. new `Opinion` with its cited causes: drives the ring at a resident's feet and every chart |
| `cross_town_gossip` | talk stage | Words crossing a town line, in both directions, whenever people of two towns have talked |
| `round_ended` | RoundManager | A town's round is over — carries its wire `TownSummary` |
| `weather_changed` | orchestrator | District-wide weather (`clear`/`cloudy`/`rain`/`snow`/`fog`): per round from `weather_schedule`, or once a day from the campaign's `weather` |
| `god_view_injection` | What if | A development from the What if page was announced to everyone |
| `gods_view_result` | `routes/gods_view.py` | The batch of wire-format reactions after an injection |
| `relationship_update` (legacy) | never published | Deprecated compatibility model; EventBus, persistence, export, and replay all deny it because player trust is capability-protected HTTP state |
| `ballot_cast` | polls | A resident voted (option null = abstained) with a confidence and a one-line reason, spread across the day's beats. Never sent for someone who cannot vote |
| `election_result` | polls, orchestrator | A town's count as it reports, then the district roll-up (tallies, turnout, winner), with anyone who could not vote named beside it |
| `simulation_ended` | orchestrator | The run is over — carries the wire `DistrictSummary` (with `election`, the swing residents and the cross-town themes) |

Additive fields ride on existing events: `round_started` carries the campaign `day`, `date`, `weekday`, `beat` and `label`, and `world_clock_tick` the `day` and `date`; `simulation_started` carries the run's `run_id`, `preset` and `plan`, and `resumed_from_day` when a run is picked up again (a page that knows the `run_id` keeps what it has seen); `agent_moved` carries `home_town` (the move's `town` is where it happens — a visitor's host town); the agent wire carries `tier`, `home_town` and `can_vote`; `news_injected` carries `news_id` and `towns`. The social model adds, all of them optional:

- on a `Conversation`: `roles`, `kind` (`talk`, `homework`, `return`, `repair`), `why` (`{kind, text}`), `matter` (`{issue, issue_label, label, argument_id}`) and `thread_id`;
- on `conversation_ended`: `town`, `outcomes` (`moved`, `firmed`, `softened`, `held`, `same`, with the argument that did most of it) and `thread`;
- on `agent_speech`: `conversation_id`, `to`, `turn`, `move` and `argument_id`;
- on `opinion_changed`: `round`, `trigger`, `influences` (each with `argument_id` and `how`), `reason`, `delta_confidence` and `held_against`, the best thing said against a view somebody kept;
- on `round_ended`: `would_have_chosen`; on every tally: `cannot_vote`.

Recordings made before a field existed replay unchanged, and a client that does not know a field can ignore it.

**The guard: `tests/test_wire_contract.py`.** Renaming an event field "just on the backend" is the classic way this architecture rots, so the contract is tested from both sides: every backend `type` literal (extracted from the `SimulationEvent` union at runtime) must be declared in `messages.ts`; every user-visible event must have an explicit `case` in the `useWebSocket` reducer (not just the catch-all); every field of a conversation and every `move` must have a name on the other side; the two tables that pace a replay must agree; and the legacy pre-rename event names (`agent_move`, `speech_bubble`, ...) must never reappear. It runs in `make test` with no API keys. The rule it enforces: **change both sides together, then run the test** — never one side casually.

`backend/simulation/replay.py` keeps a third copy of the type list (`EVENT_TYPE_MAP`, string → model class) so persisted event dicts can be deserialized back into typed events; a new event type isn't replayable until it's added there too. The shared `PRIVATE_EVENT_TYPES` policy drops denied types at EventBus, persistence, export, static staging, and replay boundaries. More importantly, replay/export requires explicit current schema and privacy markers: an unversioned artifact is refused wholesale because private influence embedded in ordinary speech or reasoning cannot be recovered by filtering event types.

## Prompt assembly

In a run, only written voices reach a model. The engine has already decided what a turn does (who raises what, whether there is an answer, who persuades whom); the model finds the words. So the prompts in `backend/simulation/prompts.py` describe a situation, never a debate, and nobody is told to defend a position or to be open-minded.

The system prompt is composed fresh for every call:

1. **Persona body** — the markdown below the frontmatter in `agents/<town>/<slug>.md`, verbatim.
2. **`--- CONTEXT ---`** — the scenario's `context_md`, and, for a resident who cannot vote, a line saying so.
3. **`--- WHAT IS KNOWN ---`** — every option in a paragraph: who or what it is and where it stands (`Scenario.what_is_known()`), in an order of this resident's own. It is in every prompt because a model fills in whatever it is not shown, and on this ballot the names belong to real people.
4. **`--- YOUR TOWN ---`** — where they live, and where they are today if that is somewhere else.
5. **`--- PEOPLE YOU KNOW ---`** — their authored relationships, with the context of each.
6. **`--- LATELY ---`** — the ten most recent memories: who said what, where, on which day.
7. **`--- WHERE YOU STAND ---`** — the latest `Opinion`, when there is one.
8. **`--- ON YOUR MIND ---`** — the persona's goal for this stretch of the campaign.
9. **`--- HOW YOU TALK ---`** — up to five of the lines the author wrote for them (`says`), other ones after every talk: shown the same few each time, a model makes a habit of them.
10. **`--- INSTRUCTIONS ---`** — an ordinary day, their own voice, only what they would say out loud. The lines above are how they sound, not a script. About whatever is on the ballot they know what is written here and nothing else: they never make up a vote, a quote, a promise or an event, and never say that somebody dodges a question they simply have not heard answered.

The user message is the moment: for a turn, the time and place, who is there and how they know each other, why they are talking, what has been said so far, and what this turn does, in one sentence. For a read-out it is a digest of what happened since the last one, with bracketed ids to cite. The model may state only what the resident's own ledger has brought within reach (`reachable_stances`): the stance they hold, the fence when they are near it, and an option they have been leaning to for more than an evening. Each voice reads the options in an order of its own, dealt so that every option leads equally often across the cast. Left alone, models drift toward each other and toward their own lean; `tests/test_model_drift.py` holds that in check with a deliberately biased provider.

A visitor who walks up to somebody talks to the same person. The chat prompt (`backend/routes/chat.py`) opens with their file, the short context, the options on the table and what is known about each, and goes on with `PEOPLE YOU KNOW`, `YOUR LIFE` (age, work, home, town), `WHAT MATTERS TO YOU`, `YOUR CURRENT STANCE` and `WHAT YOU'VE BEEN UP TO LATELY`. `IN YOUR OWN WORDS` holds up to sixteen lines of theirs, each with what it is about. `HOW YOU TALK` says how they sound at each kind of moment a visitor may bring about: agreeing, stuck for an answer, losing patience, saying goodbye. For a neighbor the first come from the scenario's arguments and the second from the phrase book. How far they trust the visitor comes last, and the last few lines of the conversation come with the message. The prompt asks them to stay in character, and to say plainly that they are a fictional resident of a simulation if somebody sincerely asks whether they are real.

The mock has no model to put that to, so `backend/providers/mock_chat.py` reads the same prompt for what the question touches (their life, somebody they know, where they stand, something that matters to them) and answers from that. Everything else people say (hello, thanks, why, an insult) gets the line the prompt has for that moment, and nothing is said twice while there is another way to say it. None of it reaches the simulation.

## Cost and caching

**Whole-system-block prompt caching is experimental and off by default.** The shared Anthropic-family implementation (`backend/providers/base.py::_AnthropicFamilyProvider`, used by both the Bedrock and Anthropic API providers) can wrap the system prompt in a content block with `cache_control: {type: "ephemeral"}`. The block also contains changing memories, stance, and goals, so an otherwise stable persona prefix does not guarantee a cache hit. Enable with `BEDROCK_CACHE_SYSTEM=1` or `ANTHROPIC_CACHE_SYSTEM=1` only after measuring representative usage; the paid API run behind the one-day NJ-11 recording wrote to the cache and never read from it.

**UsageTracker.** Every provider funnels token counts (input, output, cache reads, cache writes) and per-call cost into a shared `UsageTracker` (`backend/providers/base.py`). Costs come from the `MODEL_COSTS` catalog (with `COST_ALIASES` mapping Bedrock inference-profile ids and dated API ids onto canonical keys). Unknown OpenAI-compatible and local models report 0.0; an unknown Anthropic-family id uses the Sonnet catalog rate as an explicit estimate. In either case, verify the provider's current pricing before a paid run. The report surfaces everywhere you'd look for it: `GET /api/health`, `GET /api/simulation/status`, the `total_cost` field on the `DistrictSummary`, the `usage` block of every persisted run's `summary.json`, and the cost line `township run` prints at the end.

## Runs, recap, and replay

Pre-compute + replay is a first-class path, not a demo hack. Replayable documents
share the envelope `{"schema_version": 1, "privacy_version": 1, "events": [...]}`:

- **`data/simulation_cache.json`** — the latest run's public event log, replaced atomically as a best-effort finalization step.
- **`runs/<YYYYMMDD-HHMMSS>-<scenario-slug>-<random>/`** — the permanent record, persisted best-effort by `run_record.py`. `events.json` and `summary.json` (district summary, usage, counts, responsible-use notices, optional recap field) are written in a private staging directory, then the entire complete directory becomes visible in one same-filesystem rename. A campaign's directory is there from the end of its first day, or from where it stopped before that, with the events so far, a rollup per day under `days/` and the latest checkpoint under `checkpoints/`, and is finished in place. `recap.md` exists only when recap generation succeeds. Browse current artifacts via `GET /api/runs`, fetch one with `GET /api/runs/{run_id}`, or download a self-contained shareable bundle with `GET /api/runs/{run_id}/export`.
- **`scenarios/<id>/demo/simulation_cache.json`** — a scenario's shipped demo replay (see [scenario-format.md](scenario-format.md#demo-replay-cache-demosimulation_cachejson--optional)).

`POST /api/simulation/replay` resolves its source in that order of explicitness — `cache_path` (project-root-anchored, traversal-rejected) > `run_id` > the active scenario's demo — checks the artifact versions and event envelope, then `backend/simulation/replay.py` deserializes each event and re-publishes it through the EventBus with per-type pacing (`speed` is a multiplier). It answers the transport of a live run: pause, speed, on to the next day, stop. Because replay re-enters the exact pipeline live events use, the frontend cannot tell the difference. Unversioned runs/caches are refused rather than “upgraded”: versions predating the private-player boundary may carry private influence in fields no type filter can identify. Static demo staging enforces the same gate before publication.

The **recap** (`backend/simulation/recap.py`) is the run's account of itself: what was asked, whose mind changed and the exact line that did it, who heard the other side and stayed, who fell out and made up, and the count, or how far the vote had got when the run stopped. An option has won only when everybody has been called, and two that are level are both named. A run that ended before its vote says so and names nobody, and so do the pages. It is gathered from the event log as plain sentences. A real provider is handed those sentences and asked, once, to write them up; the mock, a failed call or a thin answer gets them as they are. It states what one run holds and predicts nothing. Finalization failures are logged and may leave `recap_markdown: null` with no `recap.md`; a completed deliberation is never failed by its own paperwork. Read it via `GET /api/simulation/recap`, `runs/<id>/recap.md`, or `township run` output.

## The campaign calendar

A scenario's optional `campaign` block (start and election dates, beat templates per weekday, scheduled news, events, weather) is expanded by `backend/simulation/calendar.py::expand_campaign` into a flat list of `RoundSpec`s — the same shape the quick plan uses, each carrying its day, date, weekday, beat and label. The `quick` preset is the scenario's `round_plan` verbatim; `campaign` is the calendar; `--days N` slides the start so the election still lands; `--until-election` drops the aftermath. The orchestrator paces beats for a live viewer: at 1× a beat lasts long enough to hear its longest conversation through, and never less than `TOWNSHIP_BEAT_PAUSE_S` (six seconds on the API; 0 turns pacing off for the CLI and tests). It honors the run control (`control.py`: pause, resume, speed, skip to the next day, stop). At every day's end, and wherever a run stops, it writes a day rollup and a checkpoint under `runs/<id>/checkpoints/`: what the run was started with (preset, days, until-election) and the last beat played, every agent's state, ledger, memories and open business, what each town is talking about, the event cursor, and what the run has cost. Only the latest is kept, since nothing reads an older one. `--resume <run_id>` or `POST /api/simulation/start {"resume": ...}` goes on from it, on the calendar the run was started with whatever is asked for now, and appends to the same event log, which then reads as one run with one beginning. A run with nothing left to play is refused. The budget guard (`budget.py`) looks before every beat, the first included, estimates it from the running mean cost and stops a paid run cleanly at `--budget`/`LLM_BUDGET_USD`; the mock, the subscription CLI and a model on your own machine are free and never stop.

## The social model

How people meet, what they say to each other, and how a mind changes. One rule sits under all of it: **nothing moves anyone off stage.** Whatever pushed a resident was said out loud, in front of them, at a place they were standing in, in a conversation a viewer could have watched. So every change of mind can name who did it, where, and with which words.

| Module (`backend/simulation/`) | What it decides |
|---|---|
| `presence.py`, `whereabouts.py` | Which town everybody is in for a beat, and at which stop |
| `encounters.py`, `ties.py` | Who talks to whom, two to four at a time, and why; how well people know each other |
| `exchange.py` | The moves of a talk: who raises what, whether there is an answer, who cuts in, how it ends |
| `words.py`, `accounts.py`, `captions.py` | The words for a turn; what people say for themselves; one line about why they met and how it went (with places the way a neighbor says them, from `backend/core/places.py`) |
| `talk.py`, `closing.py`, `live.py` | The one stage: say it, let it land, publish it; then outcomes, memories and open business |
| `arguments.py`, `persuasion.py` | The reasons a scenario gives its residents, and what hearing one does to a person |
| `influence.py`, `issues.py` | The ledger: utilities, read-out, drift, ballot |
| `threads.py` | Unfinished business: open questions, errands, quarrels |
| `opinions.py`, `attribution.py` | Saying where you stand, and the causes you cite for it |
| `news.py`, `polls.py`, `tally.py`, `district.py` | Headlines; the day of the vote; counting |
| `constants.py` | Every number, in one place, with a sentence on why |

**Meeting.** People talk to whoever is standing near them. Before a beat, routines, events and trips put everyone somewhere; then those with a reason to speak turn to somebody nearby. Knowing each other, being in the same spot, unfinished business and curiosity (someone who has just changed their mind, a visitor, somebody on the other side) pull; having just talked, and a quarrel, push. One or two people already at that spot may drift in and listen. The strongest reason is kept and becomes the caption: "Nell owed Marcus an answer." A shared stance pulls only a little (`W_SAME_SIDE`): it is the constant that most enlarges whichever side is ahead.

**Arguing.** A talk is a short plan of moves. Somebody raises their best reason, bent toward what the other person cares about and what has been in the news. The other has a real answer, or grants the point and says what weighs more with them, or has none and says so. Somebody listening may cut in, and whoever they disagree with answers them too. The arguments are scenario data (`arguments` in `options/<id>.json`): what is claimed, a few ways of saying it, a way of asking about it, and which other arguments it answers. An option without any is given one per stated position and one per trade-off.

**Changing one's mind.** A resident holds each argument with some strength, and it may have been answered for them. Hearing it raises the first, by how open they are, how much they trust the speaker, how close the case is to where they stand, and whether people they have lately talked with hold it too; hearing a good answer raises the second. Only the *change* in the whole case on an issue moves their utilities, so reasons wear out: the tenth hearing adds next to nothing, five arguments on one issue are worth no more than the issue is, and a town cannot be talked round by repetition. The person only listening takes in the most, and somebody who has said the same thing for a week is harder to move than somebody still looking. Between beats every push eases back toward who the resident is, and each time they say where they stand it becomes a little more of who they are. The read-out is the margin between the top two options: inside a band around even they are undecided, once decided they let go only well inside it, and a doubt has to outlast a night before they do. Nobody settles on something new on one person's word, either: it takes three different sources, and leaning that way two evenings running.

**Saying why.** Every push is a `LedgerEntry` with its cause, its argument and how it arrived (told, overheard, answered, or never answered). At a read-out `attribution.py` ranks the entries since the last one, with the side they pushed toward, and validates whatever a model cites against them. The reason somebody gives goes the way the number beside it went, and so does the cause that comes first, if any does: nobody who is surer than last time says what shook them. A change that no push points to says so: they have settled back to what mattered to them all along. Someone who heard the other side and stayed says that too (`held_against`).

**Unfinished business.** A point nobody could answer goes home with its owner, who may ask a friend and bring the answer back, come round and say so, or let it settle. Goals in a persona become errands: go and find Mike, ask about the tax freeze. A quarrel leaves strain and, some days later, usually somebody walks over. All of it is a `Thread` on the resident, so it survives a checkpoint and the frontend can follow it by id.

**In whose words.** The engine finds words for every turn (`words.py`). The mock says those; a real model is shown what a turn does and finds its own. A written voice says only what its persona file has it say (`says`), what the scenario wrote for the argument, or nothing, and nods. A neighbor says the scenario's lines for an argument and has a phrase book for the rest: `grammar.py` in `backend/community/` for the moves of a talk, `remarks.py` for what is said around one (small talk and what comes back, a note to self, a word about a headline, the morning after). What people say about their work, and how they get back to it, stands beside the work in `defaults.json`. The phrase book names no option, town or issue.

**A line answers the one before it.** What comes back to a question is not what comes back to small talk. After something hard (a death, a raid, a pill nobody can pay for) nobody is clever, and a voice says soberly that it is so. Somebody who is pressed puts the point another way. Two people who have never talked open differently from two who often do, and the hour and the weather have their say. Each neighbor also has a manner: plain, warm, dry or brisk. It is drawn by lot, so it says nothing about anyone's name, age, origin or work. Whoever picks up an earlier talk uses the words that were said in it. Among the lines that fit, the least worn comes first: not one these people have heard, nor one that has been going round town these two days. `accounts.py` keeps the same rule for what people say outside a talk: a voice has its own lines, or the exact words of whoever moved it.

**What the numbers are.** The constants are design choices. They are not calibrated to any electorate, and tuning them until a run matches a real result would turn a story about deliberation into an implied forecast. They are held to ranges instead: `scripts/social_report.py` plays seeded campaigns of both shipped scenarios offline and checks about two dozen properties of a town worth watching (how often people meet and with whom, how many minds change and why, how often somebody flickers, how quarrels end). A constant that leaves a range does not ship.

**Even-handedness.** Nothing in the engine knows which option is which. With the noise in first opinions switched off, `tests/test_neutrality.py` relabels the options and expects the mirrored run, and lists them in another order and expects the same one. A tie, for first place or for any other, is settled by who is asking and what the options stand for, never by a name or a place in the list. A headline nobody has scored helps the option that stands furthest out on its issue, and none when two stand there alike. The report measures how much talk alone enlarges a leader when there are no headlines. The library is checked for balance (`arguments.imbalances`), and `township scenarios` prints it with the net push of the headline schedule.

**The same story twice.** Every draw comes from a generator seeded with the scenario, the town, the round and what is being decided, and a conversation's id is derived from who met, where and when. Two runs of a package are identical under the mock, however long each answer takes, and a run resumed from a checkpoint equals one that never stopped, event for event, wherever it stopped (`tests/test_determinism.py`).

For a recording made before causes were on the wire, `frontend/src/lib/attribution.ts` derives the same shape from what each resident heard.

## Neighbors, visitors, and people who cannot vote

A town of six voices is a cast, not a community. Each town also carries 12–18 **neighbors** — generated composites committed as scenario data (`agents/<town>/_neighbors.json`, produced by `township new-neighbors` from `community.json`'s per-town lean and name mixes and `backend/community/defaults.json`). They keep routines, meet and argue like anyone, hear headlines, settle and change their minds from the ledger (publishing only a change of mind or a real swing) and vote, all without ever calling a model. Tallies count everyone; `TownSummary.by_tier` keeps voices separable.

**Nobody ever talks to someone in another town: they go.** `presence.py` settles where everybody is before every beat. A routine stop written as `"<town-id>: <landmark>"` is a commute; a hosted event (debate, town hall, fair, rally) draws two voices and three neighbors from every other town; the pairs in `cross_town_pairs` visit each other, taking turns, on Wednesday and Saturday evenings; and an errand to someone in the next town is a trip. A market keeps everyone home, and seeds, read-outs and ballots happen at home. A change of town is a world event (`agent_moved` to the host town with `home_town` set). What a visitor hears they may repeat at home.

**Residents who cannot vote.** `can_vote: false` in a persona is for someone whose own story says so. They talk, worry and change their mind like anyone. No ballot is ever cast for them, no turnout is rolled, and they are in no count of votes. On the day the record notes what they would have chosen, `round_ended.would_have_chosen` says so, and every tally names them beside its numbers, never in them.

## Demo feeds

A scenario ships one or more recordings under `demo/` (listed in `demo/manifest.json`). The static build stages every feed, whole and a day at a time, within a size budget; the player takes one from `?feed=<id>` or from **What to watch**, in the strip at the foot of the page, and seeks a long campaign from reducer checkpoints every 500 events. See [scenario-format.md](scenario-format.md#several-recordings-demomanifestjson--optional).

A recording is thousands of events with every town interleaved, which nobody can watch. `frontend/scripts/build-story.mjs` cuts each one into a story per town with `frontend/src/lib/story/`: the talks that a change of mind later cites, the exact words worth hearing, and a line of narration where one is needed. It adds nothing that is not in the recording, and an editor's notes can overrule its choices ([scenario-format.md](scenario-format.md#the-story-demostory-demonotesjson-optional)). A feed without a story plays straight through at the fixed pace of its events (`demo/pacing.ts`, the mirror of `EVENT_DELAYS` in `backend/simulation/replay.py`).

## Design decisions

| Decision | Choice | Why |
|---|---|---|
| Backend | Python + FastAPI | Native async for parallel towns and fan-out agent calls; Pydantic validation from scenario manifest to wire event |
| LLM access | Provider abstraction (`backend/providers/`) — Bedrock, Anthropic API, the `claude` CLI, OpenAI-compatible (OpenAI/OpenRouter/Ollama/LM Studio), deterministic mock | One narrow `call_agent` contract; credential auto-detection; a zero-key clone runs end to end on the mock, and CI never needs a secret |
| Scenario content | Data packages under `scenarios/`, never code | The engine is scenario-agnostic; a new deliberation is a directory, not a fork |
| Agent personas | Markdown + YAML frontmatter | Git-trackable, reviewable in a diff, editable with no code; the body *is* the system prompt |
| Memory | Plain chronological list for the prompt, plain state for the engine | The ten most recent memories fit in a prompt. What a conversation needs to know (who told whom what, who owes an answer, how well two people know each other) is kept as state, not searched for |
| Persuasion | Arguments as scenario data, moved through a deterministic ledger | A model asked to change its mind changes it for the model's reasons. Here the engine decides what lands on whom, every cause can be cited, and an author can review every claim a resident makes |
| Simulation delivery | Pre-compute + replay alongside live runs | Demo reliability and shareable runs; replay re-enters the same EventBus, so the frontend code path is identical. Chat and What if stay live |
| Frontend state | One event reducer plus validated REST bootstrap/snapshots | The discriminated event union drives simulation transitions; scenario vocabulary and roster/town snapshots have explicit runtime validation and contract tests |
| Persistence | Plain JSON files, atomic file replacement, atomic run-directory publication | Runs are append-only artifacts and mutable state is small. Private writes are durable-before-ack and corruption fails closed; operators must provide writable durable storage |

One caveat worth quoting alongside any architectural pride: the pipeline faithfully renders whatever the models produce, and per [RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md) —

> **Township is a simulation, not a poll.** Its outputs do not measure real public opinion and must never be presented as if they do.
> **The residents are fictional composites**, informed by public demographic data. No real resident is depicted.
> **Real public figures are represented through public source material**, summarized where necessary; verify the scenario's cited sources before relying on any claim.
> **Every output is an LLM artifact**, shaped by who wrote the personas and by the model's own biases.
