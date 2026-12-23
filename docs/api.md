# API reference

Township's backend is a FastAPI app (`backend/main.py`) that exposes a REST API under
`/api/*` and a WebSocket event stream at `/ws`. The examples below are illustrative
and often trimmed for readability; shapes reflect the current API, while ids, prose,
counts, timestamps, and usage depend on the active scenario and provider. Most of them
come from a three-round run of NJ-11 on the mock. To inspect your deployment directly,
start the deterministic mock provider:

```bash
LLM_PROVIDER=mock python3 -m uvicorn backend.main:app --port 8093
```

FastAPI also serves interactive OpenAPI docs at `/docs` (and the raw schema at
`/openapi.json`) on any running instance — the fastest way to poke at request shapes.

## Security and private-state model

Township has no account system or administrator login. Simulation, What if, and
voice routes are control APIs, so a deployment exposed beyond localhost still needs
an authenticating reverse proxy (see [deployment.md](deployment.md)). Browser HTTP
requests and WebSocket handshakes are restricted by the configured origin and host
allow-lists; native clients may omit `Origin`.

Player relationships and journals have a narrower protection: a random browser-held
capability sent as `X-Township-Player-Capability`. The server persists only its
SHA-256 digest and returns the same `401` for a missing, malformed, unknown, or wrong
secret. `user_id` locates a record; the capability authorizes it. Keep both values,
especially the capability, private. This prevents one browser from guessing another
player id and reading their state, but it is not a replacement for deployment auth.

On first binding, the capability digest is atomically durable before any relationship
or journal mutation can proceed. Private-state writes likewise reach disk before a
successful response. If the capability, relationship, or journal store is corrupt—or
if a required migration/write fails—the process locks all private-state routes closed
with a sanitized `503` instead of treating records as empty. Pre-capability rows have
no trustworthy owner: startup removes them from the active store and preserves them
only in a server-local `*.legacy-unbound.json` quarantine that the API never serves.

## Health

### `GET /api/health`

Server status, residents per town, and the cumulative LLM usage report.

```json
{
  "name": "Township",
  "status": "idle",
  "towns": ["dover", "montclair", "parsippany", "randolph"],
  "agent_counts": { "dover": 18, "montclair": 22, "parsippany": 25, "randolph": 19 },
  "total_agents": 84,
  "usage": {
    "total_input_tokens": 0,
    "total_output_tokens": 0,
    "total_cache_read_tokens": 0,
    "total_cache_write_tokens": 0,
    "total_tokens": 0,
    "total_cost": 0.0,
    "total_calls": 0,
    "default_model": "mock",
    "provider": "mock"
  }
}
```

`GET /` returns the same payload when no frontend build exists; once `frontend/dist`
is present, `/` serves the built app instead and `/api/health` remains the JSON
health check.

## Scenario — `/api/scenario`

### `GET /api/scenario`

The bootstrap payload the frontend fetches at startup: the question, the options
(ids, labels, colors), the towns, and the round count. All of it comes from the active
scenario. A town without a `map` is drawn from its landmarks.

```json
{
  "id": "nj11-2026",
  "title": "The NJ-11 Special Election",
  "question": "Who should represent New Jersey's 11th Congressional District — Analilia Mejia (D), Joe Hathaway (R), or Alan B. Bond (I)?",
  "decision_kind": "election",
  "options": [
    { "id": "mejia", "name": "Analilia Mejia", "label": "Mejia", "color": "#4A8FBF", "group": "Democrat" },
    { "id": "hathaway", "name": "Joe Hathaway", "label": "Hathaway", "color": "#C0792A", "group": "Republican" },
    { "id": "bond", "name": "Alan B. Bond", "label": "Bond", "color": "#9A8E80", "group": "Independent" }
  ],
  "undecided": { "id": "undecided", "label": "Undecided", "color": "#D1D5DB" },
  "towns": [
    {
      "id": "dover", "name": "Dover", "tagline": "Blackwell Street and the station",
      "color": "#E8763B", "county": "Morris County", "population": 18435,
      "map": {
        "kind": "tiled",
        "path": "assets/maps/nj11-2026/dover.tmj",
        "preview_path": "assets/maps/nj11-2026/dover-preview.png"
      }
    }
  ],
  "total_rounds": 5,
  "issues": [
    { "id": "healthcare", "label": "Healthcare and the ACA",
      "keywords": ["aca", "medicare", "medicaid", "premium", "insurance", "subsid", "health", "hospital", "prescription"] }
  ],
  "dates": {
    "decision_day": "2026-04-16",
    "prose": "Early voting runs April 6-14. Election Day is Thursday, April 16, 2026, with polls open 6:00 AM to 8:00 PM."
  },
  "responsible_use": {
    "core_notice": "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.",
    "residents_notice": "The residents are fictional composites informed by public demographic data. No real resident is depicted.",
    "subjects_notice": "The candidates are real public figures. Their documented positions are summarized from public sources; source coverage is incomplete and should be independently verified.",
    "outputs_notice": "Every output is an LLM artifact, shaped by authored personas, scenario framing, and model biases."
  }
}
```

(`towns` and `issues` truncated to one entry here; the real response lists all of them.
It also carries `round_plan`, the quick plan; `campaign`, the dates and length of the
calendar, or `null`; `presets`, which of the two can be started; and `cast`, what
residents look like.)

`issues` is what people argue about, as the scenario declares it: an `id`, a `label` a
page can print, and `keywords`, lower-case pieces of words ("subsid", "immigra") that
find the subject in a headline or in something a resident says. The `matter.issue` of a
conversation is one of these ids. A scenario that declares none serves an empty list,
and a static build made before the field existed omits it.

## Towns — `/api/towns`

### `GET /api/towns`

The validated content of every town JSON file from the active scenario, keyed by town id:
`{"towns": {"dover": {...}, "montclair": {...}, ...}}`. This is the single source of
truth for landmark coordinates, accent colors, and optional authored-map metadata.
The weather comes from `scenario.json`, not from here: `weather_schedule` for a quick
plan, the calendar's `weather` for a campaign.

### `GET /api/towns/{town_id}`

One town's JSON, or `404 {"detail": "Unknown town 'nowhere'"}`.

```json
{
  "name": "Dover",
  "county": "Morris County",
  "tagline": "Blackwell Street and the station",
  "accent_color": "#E8763B",
  "map": {
    "kind": "tiled",
    "path": "assets/maps/nj11-2026/dover.tmj",
    "preview_path": "assets/maps/nj11-2026/dover-preview.png"
  },
  "demographics": { "population": 18435, "median_hh_income": 70519 },
  "landmarks": [
    { "name": "Blackwell Street", "x": 200, "y": 328, "width": 800, "height": 48,
      "color": "#D4A574", "type": "road", "description": "Historic main street", "role": null }
  ]
}
```

(Trimmed — Dover ships 9 landmarks plus `character`, `color_theme`, and `sources`. The
one where people vote has the `role` `"polling_place"`.) Authored map paths are
scenario-qualified and must exactly match `assets/maps/<scenario-id>/<town-id>.tmj`
plus the corresponding `-preview.png`.

## Simulation — `/api/simulation`

### `POST /api/simulation/start`

Start a simulation as a background task; returns immediately. Body fields, all
optional:

| Field | Type | Meaning |
|---|---|---|
| `town` | string | Run one town only; omit to run the whole district in parallel |
| `rounds` (alias `num_rounds`) | int ≥ 1 | Cap the run at the first N rounds of the plan; omit for the full plan |
| `preset` | `quick` \| `campaign` | The manifest's round plan (default), or the multi-day calendar when the scenario declares one |
| `days` | int 1–120 | Campaign only: run the last N days, so the vote is still reached |
| `until_election` | bool | Campaign only: stop on the night of the vote |
| `speed` | 0.25–64 | How fast it plays; `1` leaves time to hear each beat's longest conversation |
| `budget_usd` | float | Stop cleanly before the beat that would spend more than this, be it the first (paid providers). A resumed run has a cap of its own |
| `resume` | string | A persisted `run_id` to go on with where it stopped. The run keeps the calendar and the towns it was started with: `preset`, `days` and `until_election` are ignored, `town` is refused |

```bash
curl -X POST http://localhost:8093/api/simulation/start \
  -H 'Content-Type: application/json' -d '{"rounds": 3}'
```

```json
{ "status": "started", "towns": ["dover", "montclair", "parsippany", "randolph"], "num_rounds": 3,
  "total_agents": 84, "preset": "quick", "resumed_from": null }
```

For one town the answer names it instead:
`{"status": "started", "town": "dover", "num_rounds": 3, "agents": 18, "preset": "quick"}`.

Errors: `409 {"status": "error", "message": "Simulation or replay already running"}`
while a run or a What if is on (a replay gives way); `400` for a campaign in a scenario
that declares none, and for a run to `resume` that is over or belongs to another
scenario; `404` for a `run_id` that is not there or has no checkpoint, as one-day runs
have none, and, with the list of valid towns, for an unknown `town`:

```json
{ "status": "error", "message": "Unknown town: gotham. Available: ['dover', 'montclair', 'parsippany', 'randolph']" }
```

### `GET /api/simulation/status`

Poll-friendly snapshot: run state, a line per resident, and live usage/cost.

```json
{
  "is_running": false,
  "towns": ["dover", "montclair", "parsippany", "randolph"],
  "agents": {
    "dover": [
      { "agent_id": "carlos-restrepo", "name": "Carlos Restrepo", "state": "idle",
        "location": "Route 46", "current_candidate": "mejia",
        "current_confidence": 44, "memories_count": 6, "conversations_count": 2 }
    ]
  },
  "has_results": true,
  "usage": { "total_input_tokens": 333817, "total_output_tokens": 10958, "total_cost": 0.0, "total_calls": 166, "provider": "mock" },
  "status": "completed",
  "current_round": 2,
  "total_rounds": 3,
  "agents_loaded": 84,
  "preset": "quick",
  "run_id": "20260721-051945-nj11-2026-a1b2c3d4",
  "day": null, "date": null, "weekday": null, "beat": null, "label": null, "total_days": null,
  "progress": 1.0,
  "paused": false, "paused_reason": null, "speed": 1.0,
  "budget": { "spent": 0.0, "limit": null, "calls": 166, "estimate_per_beat": 0.0 },
  "stopped_reason": null, "stopped_at": null
}
```

`status` is one of `idle` / `running` / `completed` (matching the frontend's
`SimulationStatus` type); a paused run is `running` with `paused` true. `agents` is
truncated above — the real response lists all 84. Rounds count from 0.

In a campaign `day` to `total_days` say where in the calendar the town is (day 17,
`"2026-04-12"`, `"sunday"`, `"morning"`). `paused_reason` is `paused` when somebody
asked for it, or says what the `claude` CLI is waiting for. A run that ended before
its plan did has a `stopped_reason` (`budget`, `signed_out` when the `claude` CLI has
nobody signed in, or `stopped` when somebody asked for it) and says where in
`stopped_at`, which is `null` when not even the first beat was played.

A replay counts as running: `status`, `is_running` and everything from `preset` to
`progress` then say where the recording is.

### `POST /api/simulation/pause`, `/resume`, `/speed`, `/skip-day`, `/stop`

The transport of a live run, or of a replay. A run is paused, and stops, when the beat
that is playing is over; a replay at once.

| Route | Body | Answer |
|---|---|---|
| `/pause` | none | `preset` to `stopped_at` of the status above, with `"status": "paused"` |
| `/resume` | none | The same, with `"status": "running"`, or `"idle"` when nothing is on |
| `/speed` | `{"multiplier": 4}`, 0.25 to 64 | `{"status": "ok", "speed": 4.0}` |
| `/skip-day` | none | `{"status": "skipping", "to_day": 18}`. The rest of the day plays without waiting, and a paused run goes on |
| `/stop` | none | The same as `/pause`, with `"status": "stopping"`. What a run has played is written up, and a campaign can be resumed |

With nothing on, `/pause`, `/skip-day` and `/stop` answer
`409 {"status": "error", "message": "No simulation is running"}`.

### `GET /api/simulation/results`

The completed run's `DistrictSummary` in frontend wire format — the response body *is*
the summary, no envelope. `404 {"error": "no_results", ...}` before any run completes.

```json
{
  "round": 3,
  "town_summaries": [
    { "town": "dover", "round": 3,
      "opinions": { "mejia": 9, "hathaway": 2, "bond": 0, "undecided": 7 },
      "top_issues": ["getting to work without a car", "rent going up again", "traffic on the highway"],
      "consensus_points": [], "fault_lines": [],
      "notable_conversations": ["Esperanza & Miguel at the factory: Abolish ICE"], "failed_agents": 0,
      "election": { "mode": "straw_poll", "tally": { "mejia": 8, "hathaway": 2, "bond": 0 }, "undecided": 6,
        "winner": "mejia", "margin": 6, "eligible": 16,
        "cannot_vote": [{ "agent_id": "miguel-hernandez", "name": "Miguel Hernandez", "would_have_chosen": null }] },
      "by_tier": { "voice": { "mejia": 4, "hathaway": 0, "bond": 0, "undecided": 2 },
        "neighbor": { "mejia": 5, "hathaway": 2, "bond": 0, "undecided": 5 } } }
  ],
  "overall_opinions": { "mejia": 34, "hathaway": 22, "bond": 2, "undecided": 26 },
  "cross_town_themes": ["Lower taxes", "Abolish ICE"],
  "election": { "mode": "straw_poll", "per_town": { "...": {} }, "district": { "...": {} }, "swing_residents": [] },
  "consensus_zones": [],
  "fault_lines": ["class sizes", "whether the plant keeps hiring"],
  "prediction": { "mejia": 40.5, "hathaway": 26.2, "bond": 2.4, "undecided": 31.0 },
  "total_agents": 84,
  "total_conversations": 34,
  "total_cost": 0.0,
  "failed_agents": 0
}
```

`prediction` is only a name: it is the share of residents at each stance when the run
ended, in percent, and it predicts nothing. `election` counts votes, or where everyone
stands when none were cast. Residents whose own story says they cannot vote are in
every count of opinion and in no count of votes: `cannot_vote` names them beside the
numbers, with what they would have chosen (`null` when they could not say, or have not
been asked yet). The key is absent when there is nobody to name.

### `GET /api/simulation/agents?town=dover`

Everybody who lives there, grouped by town (`town` query param filters to one).

```json
{
  "agents": {
    "dover": [
      { "agent_id": "carlos-restrepo", "name": "Carlos Restrepo",
        "description": "Colombian-American restaurant owner on Blackwell St, Dover. 22 years in the US.",
        "occupation": "Owner, La Finca Restaurant", "age": 51,
        "political_registration": "unaffiliated", "initial_lean": "undecided",
        "top_concerns": ["healthcare costs (no employer insurance, ACA marketplace)", "immigration enforcement (employees, community fear)"],
        "language": "Spanish primary, functional English" }
    ]
  }
}
```

(Trimmed. An entry also has everything a resident carries on the WebSocket: `opinion`,
`location`, `routine`, `relationships`, `idle_thoughts`, `tier`, `home_town`,
`can_vote` and so on.)

### `GET /api/simulation/agent/{agent_id}`

One resident in detail: recent memories (last 20) and full opinion history.
`404 {"error": "not_found", "agent_id": ...}` for unknown ids.

```json
{
  "id": "carlos-restrepo",
  "name": "Carlos Restrepo",
  "town": "dover",
  "occupation": "Owner, La Finca Restaurant",
  "memories": ["Where you started: Undecided. Elena decided already. I’m still reading the menu.",
    "10:00 AM, at La Finca Restaurant, with Amy Miller. Amy: “You don’t know me, so I’ll be quick. Two jobs isn’t a work ethic. It’s arithmetic.” You: “I have to tell Elena that one.”"],
  "opinions": [
    { "candidate": "undecided", "confidence": 23,
      "reasoning": "Elena decided already. I’m still reading the menu.",
      "top_issues": ["healthcare costs (no employer insurance, ACA marketplace)", "..."], "dealbreaker": null, "round_number": 0 }
  ],
  "location": "Route 46",
  "state": "idle"
}
```

### `POST /api/simulation/replay`

Replay a cached simulation through the WebSocket — the zero-cost way to drive the full
UI. Source resolution order: explicit `cache_path` (resolved against the project root;
paths escaping it are rejected with a 400) → `run_id` (a persisted `runs/` directory)
→ the active scenario's shipped demo cache (`scenarios/<id>/demo/simulation_cache.json`).

```bash
curl -X POST http://localhost:8093/api/simulation/replay \
  -H 'Content-Type: application/json' \
  -d '{"run_id": "20260721-051945-nj11-2026-a1b2c3d4", "speed": 10}'
```

```json
{ "status": "replaying", "total_events": 536, "speed": 10.0 }
```

`speed` is a playback multiplier, 0.1 to 1000 (default `1.0`, the pace at which people
talk: a three-week campaign then takes two hours). A replay answers the transport above,
and ends early when it is stopped or when a run, a What if or another replay is asked
for; whoever is watching gets a `simulation_ended` with the towns as far as they were
shown. Replay accepts only artifacts with
the current `schema_version` and `privacy_version` and a valid event array. This is a
privacy boundary, not just format bookkeeping: unversioned artifacts may contain
ordinary public-looking prose influenced by old private chat behavior, so Township
will not infer that they are safe. Unknown/invalid sources return a sanitized `404`;
an unversioned or obsolete artifact returns `409` with a message to regenerate it.

### `GET /api/simulation/replay/available`

Every current-version replay source this deployment can serve right now — the
scenario's demo cache (if shipped) plus persisted runs with a valid event log. Legacy
or malformed sources are omitted, and filesystem paths are never exposed.

```json
{
  "sources": [
    { "kind": "demo", "scenario_id": "nj11-2026" },
    { "kind": "run", "run_id": "20260721-051945-nj11-2026-a1b2c3d4", "scenario_id": "nj11-2026",
      "ended_at": "2026-07-21T05:19:53.376377+00:00", "events": 536 }
  ]
}
```

### `GET /api/simulation/recap`

The most recent narrative recap in Markdown — from the in-memory run if one just
finished, otherwise from the newest persisted run. `404 {"error": "no_recap", ...}`
when none exists.

```json
{
  "recap_markdown": "# In this run, the four towns chose Mejia by four votes\n\n> **Responsible-use notice:** Township is a simulation, not a poll. ...\n\nEighty-four residents of Dover, Montclair, Parsippany-Troy Hills and Randolph spent the day on one question. ...",
  "headline": "In this run, Mejia ended with the most residents behind it",
  "run_id": "20260721-051945-nj11-2026-a1b2c3d4"
}
```

## Runs — `/api/runs`

Run persistence is deliberately best-effort: completion of the deliberation is not
rolled back because final paperwork fails. When persistence succeeds, Township
atomically publishes one complete `runs/<run_id>/` directory containing
current-version `summary.json` and `events.json`; `recap.md` is present only when
recap generation succeeds. A campaign's directory is there from the end of its first
day, or from where it stopped before that, with the events so far, and is finished in
place, also when it is resumed. New ids use
`YYYYMMDD-HHMMSS-<scenario-slug>-<8-hex-random>`, and every request id is validated
before touching the filesystem.

`summary.json`, `events.json`, demo caches, and exported bundles carry
`{"schema_version": 1, "privacy_version": 1}`. Older/unversioned runs are not assumed
public: list endpoints hide them, inspection/export return HTTP 409 with
`legacy_artifact_restricted`, and replay refuses them. Regenerate or privately
review legacy material; do not add version fields by hand.

### `GET /api/runs`

List persisted runs, newest first — metadata only.

```json
{
  "runs": [
    { "run_id": "20260721-051945-nj11-2026-a1b2c3d4", "scenario_id": "nj11-2026",
      "scenario_title": "The NJ-11 Special Election",
      "started_at": "2026-07-21T05:19:45.319511+00:00",
      "ended_at": "2026-07-21T05:19:53.376377+00:00",
      "counts": { "events": 536, "towns": 4, "agents": 84, "conversations": 34 },
      "headline": "In this run, Mejia ended with the most residents behind it",
      "has_events": true }
  ],
  "restricted_legacy_runs": 0
}
```

`restricted_legacy_runs` reports how many otherwise recognizable run directories
were omitted because their summary lacked the current public-artifact markers. A
campaign that has not finished has no summary yet, and is counted here too.

### `GET /api/runs/{run_id}`

One run's full `summary.json` — artifact versions, district summary, usage, counts,
responsible-use notices, the plan it followed (`preset`, `plan`) and the `days` of it
that are over, where and why it stopped if it stopped early, and `recap_markdown` (which
may be `null`). A resumed run's usage is what all of it has cost. HTTP 404 with
`{"error": "run_not_found", "run_id": ...}` covers bad/missing ids; HTTP 404 with
`{"error": "summary_missing", ...}` covers an incomplete external directory. An
unversioned summary returns HTTP 409 with `legacy_artifact_restricted` and
`Cache-Control: no-store`.

### `GET /api/runs/{run_id}/export`

The whole run as one self-contained JSON download
(`Content-Disposition: attachment; filename="<run_id>.json"`):

```json
{
  "schema_version": 1,
  "privacy_version": 1,
  "run_id": "20260721-051945-nj11-2026-a1b2c3d4",
  "summary": { "...": "..." },
  "events": [
    { "type": "simulation_started", "agents": [], "towns": ["dover"] }
  ],
  "recap_markdown": "# In this run, the four towns chose Mejia by four votes..."
}
```

The `events` array is the same shape `POST /api/simulation/replay` consumes, so an
exported run is directly shareable and replayable on another Township instance via
`cache_path` after copying it somewhere inside that instance's application root.

## Chat — `/api/chat`

### `POST /api/chat/{agent_id}`

Talk to a resident. They answer in character, from their persona, what they think at
this point of the run, and what has happened to them lately. A best-effort private
trust classification follows the reply. Player chat never enters a resident's shared
memory, changes their shared opinion, or publishes a player-state WebSocket event.

Request: `{"message": "...", "conversation_history": [...], "user_id": "...", "user_profile": {...}}` —
only `message` is required and is limited to 4,000 characters.
`conversation_history` is what the two of you have said so far, oldest first:
`[{"role": "user"|"agent", "content": "..."}]`, at most 12 messages of at most 4,000
characters each. The server keeps no transcript of its own, so a client that wants a
resident to remember what was said a minute ago sends it along. Omitting `user_id` gives
request-local trust with no persistence. Supplying it requires the capability header
and atomically binds a new id on first mutation. `user_profile` (name, town,
top_concerns, political_leaning) enriches the prompt and, for an authorized id, the
private relationship; its prompt-bearing fields and concern list are bounded.

```bash
PLAYER_CAPABILITY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
curl -X POST http://localhost:8093/api/chat/relationships/register \
  -H 'Content-Type: application/json' \
  -H "X-Township-Player-Capability: $PLAYER_CAPABILITY" \
  -d '{"user_id": "docs-demo"}'

curl -X POST http://localhost:8093/api/chat/carlos-restrepo \
  -H 'Content-Type: application/json' \
  -H "X-Township-Player-Capability: $PLAYER_CAPABILITY" \
  -d '{"message": "What matters most to you in this election?", "user_id": "docs-demo",
       "user_profile": {"name": "Sam", "town": "dover", "top_concerns": ["property taxes"]}}'
```

```json
{
  "response": "I close, I do the numbers, and the insurance is always the biggest one.",
  "agent_id": "carlos-restrepo",
  "agent_name": "Carlos Restrepo",
  "opinion": { "candidate": "mejia", "confidence": 44, "reasoning": "...", "top_issues": ["healthcare costs (no employer insurance, ACA marketplace)", "..."], "dealbreaker": null, "round_number": 2 },
  "opinion_changed": false,
  "trust": 5,
  "trust_band": "warming",
  "relationship": { "trust": 5, "encounters": 1, "topics_discussed": ["What matters most to you"] }
}
```

`trust` runs −100…100; `trust_band` is `hostile` / `guarded` / `warming` / `friend`
and changes how open the resident is with this authorized player. `relationship` is the
full private record for local UI synchronization. Errors include `401` for a bad
capability, `404 {"error": "agent_not_found"}`, and a sanitized
`503 {"error": "llm_unavailable"}` when a provider call fails.

Without a model, the mock answers from the same prompt: it finds the concern, the
person or the choice a question touches and says one of the resident's own lines about
it, and it says so when a question touches nothing of theirs.

### `POST /api/chat/auto/{agent_id}`

The server writes *both* sides: a persona built from `user_profile` speaks for the
player, then the resident replies. Request:
`{"user_profile": {...}, "conversation_history": [{"role": "user"|"agent", "content": "..."}], "user_id": "..."}`
(`user_profile` required). A supplied `user_id` has the same capability requirement
as direct chat, and history has the same bounds; unknown roles are rejected.

```json
{
  "user_message": "Property taxes. That’s what I keep thinking about. What’s it like for you?",
  "agent_response": "The lease went up twelve percent. That’s the taxes, the landlord says. Bueno.",
  "agent_id": "carlos-restrepo",
  "agent_name": "Carlos Restrepo",
  "should_end": false,
  "opinion": { "candidate": "mejia", "confidence": 44, "...": "..." },
  "opinion_changed": false,
  "trust": 10,
  "trust_band": "warming",
  "relationship": { "trust": 10, "encounters": 2, "topics_discussed": ["What matters most to you", "Property taxes. That’s what I"] }
}
```

`should_end` flips true after four exchanges so the UI can wind the conversation down.

### `POST /api/chat/relationships/register`

Body `{"user_id": "..."}` plus `X-Township-Player-Capability`. Binds a new or
already-bound player id to that secret, or verifies an existing binding, without
returning private state. Returns `{"status": "ok"}`. The browser calls this
idempotently before its first read; chat and journal writes can also perform first
binding atomically. Pre-capability records are quarantined at startup and cannot be
claimed by registering their old `user_id`.

### `GET /api/chat/relationships/{user_id}`

What each resident remembers about this player — persisted to
`data/state/relationships.json` across restarts. Requires the capability header and
returns `Cache-Control: no-store`.

```json
{
  "user_id": "docs-demo",
  "relationships": {
    "carlos-restrepo": {
      "trust": 10,
      "encounters": 2,
      "topics_discussed": ["What matters most to you", "Property taxes. That’s what I"],
      "last_chat_at": "2026-07-21T05:20:25.303039+00:00",
      "last_message_at": "2026-07-21T05:20:25.303039+00:00",
      "last_classification": "curious"
    }
  }
}
```

### `POST /api/chat/relationships/reset`

Body `{"user_id": "...", "agent_id": "..."}` plus the capability header — omit
`agent_id` to clear every relationship for that user. Returns
`{"status": "ok", "cleared": 1}`. A relationship mutation is atomically persisted
before its success response; a storage failure locks private state and returns 503.

## What if — `/api/gods-view`

The API behind the **What if** page: put a development that has not happened to a live
town and see how people take it.

### `GET /api/gods-view/scenarios`

The presets shipped with the active scenario (`scenarios/<id>/god-scenarios.json`).
NJ-11 ships 8.

```json
{
  "scenarios": [
    { "id": "ice-dover", "name": "ICE Enforcement in Dover",
      "description": "ICE conducts a workplace enforcement operation at a Dover restaurant, detaining 3 undocumented workers. ...",
      "category": "immigration",
      "expected_impact": "Dover agents shift strongly toward Mejia on immigration. ...",
      "affected_towns": ["dover", "parsippany", "randolph", "montclair"] }
  ]
}
```

### `POST /api/gods-view`

Put a development, in your own words, to every resident and collect what they make of
it. Neighbors take it through the influence ledger; every written voice is asked, so on
a real provider this live call costs real money. The ledger goes by what it is about: it
helps the option that stands furthest out on that issue, and none when two stand there
alike. In a town that has not run yet everybody first says where they start, which asks
the voices once more. After a run it happens at the hour the run has reached, and people
who have voted may change their mind like anyone; no ballot changes. Body:
`{"description": "..."}`. The trimmed description must contain 1–4,000 characters. A run
and a What if share one reservation; while either is on, this endpoint returns HTTP 409
(a replay gives way):

```json
{
  "status": "error",
  "message": "Another simulation, replay, or injection is already running"
}
```

```bash
curl -X POST http://localhost:8093/api/gods-view \
  -H 'Content-Type: application/json' \
  -d '{"description": "A major local employer announces a shutdown, displacing hundreds of workers"}'
```

```json
{
  "status": "complete",
  "description": "A major local employer announces a shutdown, displacing hundreds of workers",
  "total_agents_reacted": 84,
  "reactions": [
    { "agent_id": "priya-patel", "agent_name": "Priya Patel", "town": "montclair",
      "headline": "A major local employer announces a shutdown, displacing hundreds of workers",
      "emotional_response": "anxious", "impact_on_vote": "strengthens_current",
      "reasoning": "Honestly, three part-timers at twenty-five an hour? Listen, do the math. I have." }
  ],
  "impact_summary": { "strengthens_current": 27, "weakens_current": 28, "changes_mind": 0, "no_effect": 29 },
  "emotional_summary": { "angry": 0, "hopeful": 0, "anxious": 55, "indifferent": 28, "confused": 1 },
  "opinion_shifts": [
    { "agent": "Tyler & Megan Hart", "town": "randolph", "before": "undecided", "after": "hathaway", "confidence_change": 7 }
  ],
  "opinion_distribution_before": { "mejia": 34, "hathaway": 22, "bond": 2, "undecided": 26 },
  "opinion_distribution_after": { "mejia": 34, "hathaway": 23, "bond": 2, "undecided": 25 },
  "usage": { "total_cost": 0.0, "total_calls": 213, "provider": "mock" }
}
```

The same wire-format reaction array is also broadcast so open clients see it without
polling. The `gods_view_result` event is intentionally smaller than the HTTP response:

```json
{
  "type": "gods_view_result",
  "prompt": "A major local employer announces a shutdown, displacing hundreds of workers",
  "reactions": [{ "agent_id": "priya-patel", "agent_name": "Priya Patel", "town": "montclair", "headline": "...", "emotional_response": "anxious", "impact_on_vote": "strengthens_current", "reasoning": "..." }]
}
```

Impact totals, opinion distributions, shifts, usage, and HTTP `status` remain
request-response fields; they are not duplicated in the event.

## Journal — `/api/journal`

Per-player conversation log, persisted to `data/state/journal.json`. Every endpoint
requires `X-Township-Player-Capability`; the first authorized journal write may bind
a new id, while reads and deletes require an existing binding. Private responses use
`Cache-Control: no-store`.

### `POST /api/journal/entry`

Append an entry. Required: `user_id`, `agent_id`. Optional: `agent_name`, `town`
(filled in from the resident when omitted), `transcript`
(`[{role, content, ts?}]`), `opinion_before/after`, `trust_before/after`.
Returns `{"status": "ok", "total_entries": 1}`.
The capability binding and journal mutation are atomically persisted before this
success response. A persistence failure returns 503 and locks all private-state
routes closed until the operator repairs storage and restarts the process.

### `GET /api/journal/{user_id}`

```json
{
  "user_id": "docs-demo",
  "entries": [
    { "agent_id": "carlos-restrepo", "agent_name": "Carlos Restrepo", "town": "dover",
      "transcript": [
        { "role": "user", "content": "What matters most to you?", "ts": null },
        { "role": "agent", "content": "Property taxes, mostly.", "ts": null }
      ],
      "opinion_before": null, "opinion_after": null,
      "trust_before": 0, "trust_after": 5,
      "created_at": "2026-07-21T05:20:33.675252+00:00" }
  ]
}
```

### `DELETE /api/journal/{user_id}`

Clear a user's journal: `{"status": "ok", "cleared": 1}`. Deleting an unknown,
authorized journal is an idempotent no-op and does not allocate a record.

## Voice — `/api/transcribe` and `/api/tts`

Both are server-side proxies so the browser never holds a key, and both degrade
gracefully: **without the relevant key they return `503` with a parseable JSON body**,
and the frontend hides the voice features.

### `POST /api/transcribe`

Multipart upload (`audio` file field) → OpenAI Whisper (`whisper-1`) via the
server's `OPENAI_API_KEY`. A recording may be 25 MiB at most: a larger one returns
`413` with `error: "audio_too_large"`, and a request that is larger still is refused
with `413` (`error: "too_large"`) before any of it is written to disk. Success:
`{"transcript": "..."}`. Without a key:

```json
{ "transcript": "", "error": "transcription_unavailable", "message": "OPENAI_API_KEY is not configured on the server." }
```

The same `503` shape covers missing/empty uploads and upstream Whisper failures.

### `POST /api/tts`

Body `{"text": "...", "voice_id": "..."}` (`voice_id` optional; defaults to
ElevenLabs' "Rachel") → streams back `audio/mpeg` using the server's
`ELEVENLABS_API_KEY`. Text is limited to 5,000 characters; custom voice IDs must be
a single 1–100 character URL-safe segment (`A–Z`, `a–z`, digits, `_`, or `-`).
Without a key:

```json
{ "error": "tts_unavailable", "message": "ELEVENLABS_API_KEY is not configured on the server." }
```

## WebSocket — `/ws`

Connect to `ws://<host>/ws` (the Vite dev server proxies it to the backend). The
server accepts browser connections whose `Origin` is your own machine or matches
`ALLOWED_ORIGINS`, registers them with the event bus, and pushes every simulation
event as one JSON message. Non-browser clients may omit `Origin`. Send the literal
text `ping` to receive `{"type":"pong"}` as a keepalive.

Every message is a discriminated union on `type` — the authoritative definitions live
in `frontend/src/types/messages.ts` (`SimulationEvent`), mirrored by
`backend/core/types.py` and guarded by `tests/test_wire_contract.py`.

| `type` | When it's emitted |
|---|---|
| `simulation_started` | A run (or replay) begins — carries the full `AgentState[]` roster and town list; the UI resets from this. With `resumed_from_day` and the `run_id` it already knows, the UI goes on instead |
| `round_started` | Each round of the plan opens (`round`, `total_rounds`; in a campaign also `day`, `date`, `weekday`, `beat` and `label`) |
| `world_clock_tick` | The round's scripted clock time (`hour`, `minute`) — drives the in-game day/night cycle |
| `weather_changed` | The weather of a new round, or of a new day in a campaign (`clear`/`cloudy`/`rain`/`snow`/`fog`) |
| `agent_moved` | A resident heads to a landmark, or arrives in another town (optional exact `x`/`y` target) |
| `conversation_started` | Two to four people standing in one place begin to talk — the full `Conversation` object (see below) |
| `agent_speech` | One line, whole. Inside a talk it names its `conversation_id`; a remark about the news does not |
| `conversation_ended` | The conversation wraps with its `summary` and what it did to each person |
| `news_injected` | A headline reaches the town (`headline`, `description`, `round`, `news_id`, and `towns`, empty for all of them) |
| `news_reaction` | One written resident's `NewsReaction` to it (emotional response, impact on vote, reasoning) |
| `opinion_changed` | Somebody says where they stand (old vs. new `Opinion`): everybody at the start, a written resident at every read-out whether they moved or not, a neighbor once they change their mind or swing, and whoever a What if has moved |
| `cross_town_gossip` | People of two towns have talked: each side's words, once in each direction |
| `ballot_cast` | A resident voted (`option` null = abstained). Never sent for someone who cannot vote |
| `election_result` | A town's count as it reports, then the district's (`town` null) |
| `round_ended` | The round closes with per-town `TownSummary[]` |
| `simulation_ended` | The run completes — carries the final `DistrictSummary` |
| `god_view_injection` | A development from the What if page reaches the town |
| `gods_view_result` | `{prompt, reactions}`, what people made of it; summaries and usage remain in the HTTP response |
| `relationship_update` (legacy) | Never emitted. The old shape remains parseable for compatibility, but is denied at EventBus, persistence, export, and replay boundaries |

### A conversation on the wire

Everything below `timestamp` and beyond the text of a line is optional: recordings made
before a field existed omit it, and a client that does not know one can ignore it.

```json
{ "type": "conversation_started", "conversation": {
    "id": "fed34c7a", "town": "harlow-crossing", "location": "Harlow Firehouse",
    "participants": ["scott-king", "colleen-doyle"], "participant_names": ["Scott King", "Colleen Doyle"],
    "topic": "Eleven extra minutes", "summary": "", "round": 5, "timestamp": "2026-10-27T07:30:00",
    "roles": { "scott-king": "initiator", "colleen-doyle": "respondent" },
    "kind": "return", "why": { "kind": "answer", "text": "Scott owed Colleen an answer." },
    "matter": { "issue": "roads", "issue_label": "Roads, bridges and basic upkeep",
                "label": "Eleven extra minutes", "argument_id": "roads.eleven-minutes" },
    "thread_id": "th:42f329b8" } }
{ "type": "agent_speech", "agent_id": "scott-king", "agent_name": "Scott King", "town": "harlow-crossing",
  "text": "I owe you an answer. Wait-listed. The sign says eight tons today.", "location": "Harlow Firehouse",
  "sentiment": "neutral", "gesture": "point", "conversation_id": "fed34c7a",
  "to": "colleen-doyle", "turn": 0, "move": "come_back", "argument_id": "roads.eleven-minutes" }
{ "type": "conversation_ended", "conversation_id": "fed34c7a", "town": "harlow-crossing",
  "summary": "Scott came back to Colleen with an answer.",
  "takeaways": { "scott-king": "I told Colleen I hadn’t moved. I moved a little.",
                 "colleen-doyle": "Scott and I could do this all week." },
  "outcomes": [{ "agent_id": "scott-king", "outcome": "softened", "argument_id": "roads.no-reserve" },
               { "agent_id": "colleen-doyle", "outcome": "held", "argument_id": "roads.eleven-minutes" }],
  "thread": { "id": "th:42f329b8", "kind": "unanswered", "status": "returned",
              "owner": "scott-king", "other": "colleen-doyle" } }
```

- `participants` lists whoever opened first, then whoever answered, then listeners; `roles`
  says the same by id. All of them are at `location` in `town`.
- `why.text` and `summary` are captions: past tense, at most 84 characters. `why.kind` is
  `place`, `tie`, `curious`, `visit`, `errand`, `answer`, `help` or `repair`.
- `matter.label` says in 32 characters or fewer what the talk is about. `matter` is null
  when nothing was at stake.
- `move` says what a line does (`raise`, `counter`, `hold`, `no_answer`, ...); the whole list
  is `TalkMove` in `messages.ts`. `outside` is said on the day of the vote by someone who
  cannot cast one.
- `outcome` is `moved`, `firmed`, `softened`, `held` (heard the other side and stayed) or
  `same`. `takeaways` holds a note only for people the talk did something to.
- A `thread` can be followed by its `id`: `unanswered` goes open → answered → returned (or
  settled, lapsed, came_round), `errand` open → done or missed, `quarrel` open → repaired or
  drifted.

An `opinion_changed` cites what did it. Each of its `influences` has a `ref` (`conv:<id>`,
`news:<id>`, `event:<id>`, `god:<n>` for the nth What if, `persona:<issue>`), a `direction` relative to
where the resident now stands, a `weight`, and where an argument was behind it, the
`argument_id` and `how` it reached them (`told`, `overheard`, `answered`,
`no_answer`). The first goes the way the resident went, if any does, and so does the
`reason`. `held_against` is the strongest thing said against a view they kept.
`round_ended.would_have_chosen` maps residents who cannot vote to what they would have
chosen.

Replays (`POST /api/simulation/replay`) push the same public simulation event stream,
so a client cannot tell a recording from a live run, and does not need to. Browser-private
relationship and journal state is neither recorded nor replayed.
