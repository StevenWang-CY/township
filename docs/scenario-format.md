# Scenario package format

A *scenario* is everything Township needs to stage one civic deliberation: the question a community faces, the options on the table, the towns it plays out in, the residents who argue about it, the news beats that land mid-argument, and the round-by-round plan the engine follows. It is a plain directory under `scenarios/` — JSON manifests plus markdown personas, no code.

The engine itself is scenario-agnostic. `backend/simulation/round_manager.py` and `backend/simulation/orchestrator.py` read every piece of content from the loaded scenario; nothing about NJ-11 (or any election) is hardcoded. Pick the active scenario with the `SCENARIO` environment variable:

```bash
SCENARIO=millbrook-budget python -m uvicorn backend.main:app --reload --port 8001
```

The default is `nj11-2026`. Two complete packages ship with the repo and double as reference implementations:

- `scenarios/nj11-2026/` — a retrospective congressional special election (`kind: "election"`, 4 towns, 26 written residents)
- `scenarios/millbrook-budget/` — a fictional town-meeting budget vote (`kind: "vote"`, 2 towns, 8 written residents)

`township new-scenario my-town-vote` creates a validated package. In a source
checkout it writes to that checkout's `scenarios/`; from an installed wheel it
writes to `./scenarios/` in the current working directory. Both the CLI and server
search the launch directory before bundled examples. Set `TOWNSHIP_SCENARIOS_DIR`
to use a different authoring and runtime root.

## Directory layout

```
scenarios/<id>/
├── scenario.json          # the manifest — validated against ScenarioConfig
├── towns/
│   └── <town-id>.json     # per-town layout, demographics, accent color
├── options/
│   └── <option-id>.json   # rich per-option data (positions, background, the reasons for and against)
├── agents/
│   └── <town-id>/
│       ├── <slug>.md      # persona files (the voices): YAML frontmatter + markdown body
│       └── _neighbors.json  # OPTIONAL generated background residents (the neighbors tier)
├── community.json         # OPTIONAL per-town small talk, and the mixes the neighbor generator draws from
├── context/               # OPTIONAL extra briefing material
│   ├── debate-excerpts.json
│   └── logistics.json
├── god-scenarios.json     # OPTIONAL developments to offer on the What if page
├── cast.json              # OPTIONAL what residents look like, by id (backend/core/looks.py)
└── demo/
    ├── simulation_cache.json   # OPTIONAL a recording to watch without a run or a key
    ├── manifest.json           # OPTIONAL when there is more than one recording
    ├── notes.json              # OPTIONAL what a person wrote about the recordings
    └── story/                  # each recording cut into a story per town (built)
```

The loader is `load_scenario()` in `backend/core/scenario.py`. It validates the manifest with Pydantic, loads every town and option file, parses all personas, and fails loudly on anything inconsistent (see [Validation](#validation)).

## `scenario.json` field reference

The manifest schema is `ScenarioConfig` in `backend/core/scenario.py`. Every field, its type, and the engine component that consumes it:

| Field | Type | Required | Consumed by |
|---|---|---|---|
| `id` | `str` | yes | Everything — reported by `GET /api/scenario`, stamped into run ids. It must be the name of the package's directory; the loader refuses a package where the two differ |
| `title` | `str` | yes | Prompt templating (tool descriptions, conversation openers), UI header via `GET /api/scenario` |
| `question` | `str` | yes | Seed and opinion prompts (`backend/simulation/prompts.py`), the recap; UI |
| `kind` | `str` | no (default `"vote"`) | `"election"` or `"vote"` — served as `decision_kind` by `GET /api/scenario`; the frontend's `ScenarioContext` switches its wording accordingly |
| `options` | `list[ScenarioOption]` | yes (≥ 1, unique ids) | The stance roster. Ids become the `FormOpinion` tool's `candidate` enum (`backend/tools/schemas.py::build_tools`); colors/labels drive every chart |
| `undecided` | `UndecidedSpec` | no | The "no stance yet" bucket: `id` (default `"undecided"`), `label` (default `"Undecided"`), `color` (default `"#D1D5DB"`). Always appended to the stance roster |
| `dates` | `DatesSpec` | yes | `decision_day` (ISO date) + `prose` (human framing). The prose goes into the seed briefing; both are served to the UI |
| `responsible_use` | `ResponsibleUseSpec` | yes | The mandatory canonical `core_notice` plus three non-empty scenario-specific disclosures (`residents_notice`, `subjects_notice`, `outputs_notice`), shown persistently in the UI and embedded in run artifacts |
| `context_md` | `str` | yes | The framing every written resident is given — appended to **every** voice's system prompt as `--- CONTEXT ---` (`backend/simulation/prompts.py`) |
| `context_short_md` | `str` | yes | Compact context for chat (`backend/routes/chat.py`) |
| `round_plan` | `list[RoundSpec]` | yes (≥ 1) | The quick plan: a handful of rounds in one day — see [Round plan and phases](#round-plan-and-phases) |
| `news` | `list[NewsItem]` | no | The headlines: `{id, headline, description}`, and optionally `effects`, `towns` and `neutral` ([below](#issues-alignment-and-news-effects-the-influence-model)). Rounds and the campaign calendar name them by `id` |
| `cross_town_pairs` | `list[CrossTownPair]` | no | Friendships that cross a town line — see [Friends in the next town](#friends-in-the-next-town) |
| `cross_town_meeting_place` | `str` | no | Accepted for the sake of older packages, and ignored: friends meet at a landmark in one of the two towns |
| `weather_schedule` | `list[str]` | no | Quick plan only: empty, or exactly one entry per round. The orchestrator publishes a district-wide `weather_changed` event for each. Valid values: `clear`, `cloudy`, `rain`, `snow`, `fog`. A campaign has a `weather` list of its own |
| `gossip_rounds` | `list[int]` | no | Quick plan only: the rounds in which cross-town friends visit each other. A campaign uses Wednesday and Saturday evenings |
| `town_order` | `list[str] \| None` | no | Display/iteration order for towns (`Scenario.town_ids`). Towns not listed are appended alphabetically so nothing silently disappears |
| `issues` | `list[IssueSpec]` | no | What people argue about — see [Issues, alignment and news effects](#issues-alignment-and-news-effects-the-influence-model). Served by `GET /api/scenario`, so a page can name the subject of a talk |
| `campaign` | `CampaignSpec` | no | A calendar of days instead of a handful of rounds — see [Campaign calendar](#campaign-calendar-campaign--optional) |

### Options

Each entry in `options`:

```json
{
  "id": "greenway",                      // stance id — what residents lean toward and vote for
  "name": "The Riverwalk Greenway",      // full display name
  "label": "Greenway",                   // short label for charts and pins
  "color": "#3E8E5A",                    // this option's color everywhere in the UI
  "group": "invest",                     // optional grouping (party for elections)
  "data_file": "options/greenway.json"   // optional path to rich data, relative to the scenario dir
}
```

When `data_file` is omitted the loader falls back to `options/<id>.json`; when neither exists the option has no data of its own. That is enough to begin with, and it gives residents little to say.

### Responsible-use metadata

Every package describes its own subjects accurately instead of inheriting an
election-specific disclaimer. All four strings are required and travel through
`GET /api/scenario`, the persistent product disclosure, persisted run summaries,
and JSON exports:

```json
"responsible_use": {
  "core_notice": "Township is a simulation, not a poll. Its outputs do not measure real public opinion and must never be presented as if they do.",
  "residents_notice": "The residents are fictional composites. No real resident is depicted.",
  "subjects_notice": "The places and policy choices in this scenario are fictional.",
  "outputs_notice": "Every output is an LLM artifact shaped by authored personas, scenario framing, and model biases."
}
```

The `core_notice` must match that sentence exactly; both the backend loader and
static-demo staging reject replacements or appended qualifications. Rewrite the
other three for the package: distinguish fictional and real places, identify real
public figures, describe whether material is quoted or summarized, and name the
limits of the source coverage. A source list is not claim-level verification;
never use quotation marks unless the package preserves exact wording from a cited
primary source.

### Round plan and phases

Each `RoundSpec`:

```json
{ "round": 2, "clock": "13:00", "phases": ["converse", "opinion"], "news_ids": [] }
```

- `round` numbers must be **0-based, unique, and contiguous** (`0..N-1`) — validated at load, so "run the first N rounds" is a plain slice everywhere (`POST /api/simulation/start`, `township run --rounds`).
- `clock` is the hour of the round, `"HH:MM"` in 24-hour form (default `"12:00"`). It decides where everybody's routine has them, and so who can meet whom. It also goes out as a `world_clock_tick` event and is the hour on screen.
- `phases` run **in the order you declare them** (`RoundManager.run_town_round`):

| Phase | What the engine does |
|---|---|
| `seed` | Everyone starts where their persona says they do. Voices are shown the full briefing (`Scenario.build_full_context()`: title, question, dates, every option's rich data, plus any `context/` extras) and put it in their own words |
| `converse` | Residents who have a reason to speak turn to somebody standing near them; two to four people talk, at that landmark, about one argument. Every line is published, and whatever moves a listener was said in front of them |
| `news` | Publishes a `news_injected` event for each id in this round's `news_ids`; everyone's ledger moves, voices say what they make of it |
| `opinion` | Everyone says where they stand now. Only a voice, or a neighbor who has changed their mind or swung, is published; each `opinion_changed` cites its causes |
| `decide` | Everyone left to vote does: one `ballot_cast` each, and none for a resident who cannot vote |

Four more phases, `reflect`, `vote`, `results` and `aftermath`, belong to a [campaign](#campaign-calendar-campaign--optional).

- `news_ids` may only reference ids that exist in the top-level `news` list — the loader rejects unknown ids.

A typical arc (both shipped scenarios use it): round 0 seeds, middle rounds interleave `converse` + `news`, the final round runs `converse` + `opinion` (NJ-11 adds `decide`).

### Issues, alignment and news effects (the influence model)

Township's engine keeps a deterministic **influence ledger** for every
resident (see `backend/simulation/influence.py`): a utility per option that
arguments and headlines push by bounded amounts. Three optional blocks make
that model speak the scenario's language, and the options' `arguments` give
people something to say ([below](#arguments-the-reasons-people-give)). Without them the engine
derives issues from the options' `positions` and treats every stated position
as "for", which works but is flat.

```jsonc
"issues": [
  { "id": "healthcare", "label": "Healthcare and the ACA",
    "keywords": ["aca", "medicare", "premium", "insurance"] },
  { "id": "taxes", "label": "Property taxes and SALT", "keywords": ["property tax", "salt"] }
]
```

- `issues[].id` — a slug. `label` names the subject of a talk and the common
  ground in a summary. `keywords` find the issue in what an author wrote: a
  resident's `top_concerns`, a goal, a headline. They are lower-case, and matched
  from the beginning of a word: `subsid` finds "subsidies". One of five letters
  or fewer has to be the whole word, endings aside, so `ice` is not found in
  "price"; when the text has it in capitals, it counts for more. The words of
  the label count too, and a common id (`healthcare`, `taxes`, `jobs`) brings a
  few words of the engine's own.
- `options/<id>.json` gains `"alignment": { "<issue-id>": -1..1 }` — where the
  option stands on each issue (1 = for, −1 = against, 0 = silent). Keys must be
  declared issue ids when `issues` exists.
- `news[].effects` — `[{ "issue", "option", "delta" }]` (−1..1): how a headline
  moves the case for an option on an issue, scaled by each resident's weight on
  that issue and their `media_diet`. `news[].towns` (optional) limits a
  headline to the listed towns; empty means district-wide.
- `news[].neutral` (optional, default `false`) — procedural coverage such as
  "debate tonight" or "early voting opens": residents still react to it, but
  the engine's keyword fallback (which otherwise nudges the ledger toward the
  option most aligned with the headline's issue, unless two are aligned with it
  alike) stays off. The morning-after result headline is neutral by construction.

Personas may pin the model's traits in frontmatter (all optional):
`persuadability` (0–1, default 0.35 registered / 0.6 unaffiliated; somebody
who has not decided is a little more open than that while it lasts),
`party_loyalty` (0–1, default 0.5 / 0.1), `media_diet` (0–1, default 0.5),
`turnout` (0–1, default from confidence and registration), `issue_weights`
(`{ "<issue-id>": weight }`, replaces the rank of `top_concerns`), and `tier`
(`voice` speaks through the model; `neighbor` lives in the ledger only). Pin
one wherever the story you wrote disagrees with the default: somebody voting
for a party for the first time is registered with it and not loyal to it, and
without `party_loyalty` the engine cannot know that.

What comes out: every `opinion_changed` after the seed carries a `trigger`,
`influences` (bracketed refs the resident cited, validated against the ledger,
or filled from it), a one-line `reason` and `delta_confidence`; the decide
phase emits one `ballot_cast` per resident who can vote; town and district summaries carry
an `election` block (`mode: ballots | straw_poll`, tally, winner, margin,
turnout, abstained). The deterministic mock provider renders the ledger
directly, so a keyless run changes its mind for real.

### Campaign calendar (`campaign`) — optional

`round_plan` is the **quick** preset: a handful of rounds in one day. A
scenario that declares `campaign` also gets the **campaign** preset, a
multi-day calendar the engine expands into beats (`township run --preset
campaign`, or `POST /api/simulation/start {"preset": "campaign"}`):

```jsonc
"campaign": {
  "start_date": "2026-03-27", "election_date": "2026-04-16", "aftermath_days": 1,
  "beats": {
    "weekday":  [ { "beat": "morning", "clock": "07:30", "phases": ["converse"] },
                  { "beat": "midday",  "clock": "12:30", "phases": ["news", "converse"] },
                  { "beat": "evening", "clock": "18:30", "phases": ["converse", "opinion"] } ],
    "saturday": [ … ], "sunday": [ { "beat": "evening", "clock": "18:00", "phases": ["reflect"] } ],
    "election": [ { "beat": "early", "clock": "07:00", "phases": ["vote"] }, …,
                  { "beat": "night", "clock": "21:00", "phases": ["results"] } ],
    "aftermath": [ { "beat": "morning", "clock": "08:30", "phases": ["aftermath"] } ]
  },
  "news_schedule": [ { "day": 2, "beat": "midday", "news_id": "aca-subsidies" } ],
  "events": [ { "day": 12, "beat": "evening", "kind": "debate", "label": "Debate night in Montclair",
                "host_town": "montclair", "news_id": "debate-night",
                "effect": { "kind": "confidence", "delta": 6 } } ],
  "weather": ["clear", "cloudy", "rain", …]
}
```

- `aftermath_days` (default 1, at most 7) is how long it goes on after the vote.
- Day types: `weekday`, `saturday`, `sunday`, `election`, `aftermath` (the
  weekday template fills any missing weekend type; election and aftermath
  must be explicit to exist). Phases beyond the quick set: `reflect` (a
  week's read-out), `vote` (a share of residents casts ballots on each
  election beat — early 35%, midday 30%, evening everyone left), `results`
  (publishes `election_result` per town and for the district) and
  `aftermath` (residents react to the result as a headline).
- `news_schedule` places headlines on days (and optionally beats). A headline
  brings the `news` phase with it to the beat it is scheduled for. One without
  a beat, or for a beat that day does not have (a Sunday has no midday), lands
  with the day's other news, or first thing if no beat carries any. A beat whose
  `news` phase has nothing scheduled runs without it.
- `events` land on a beat, one to a beat: a second one written for the same beat
  is left out. Without a `beat`, or for one that day does not have, an event
  takes the first free beat of its day. `label` is what the day is called on
  screen. `kind` is one of `debate`, `town_hall`, `canvass`, `mailer`,
  `endorsement`, `market`, `fair`, `rally`, `scandal`, `weather`, `holiday`.
- With a `host_town`, a debate, town hall, rally, market or fair gathers a good
  part of that town (three voices in four, a little over half of the neighbors)
  at a landmark whose name suits it: a hall, a plaza, a park. The beat needs
  `converse` for that. All but the market also bring two voices and three
  neighbors from every other town. While a market is on, nobody leaves town.
- An event may carry a headline (`news_id`) and an `effect`, which reaches the
  towns in `effect.towns`, or all of them when that is empty. Give it a `delta`:
  without one it does nothing. `confidence` makes people who have decided a
  little surer (`delta` in points, 4 to 6 in the shipped campaigns).
  `undecided_nudge` moves some of the undecided further the way they already
  lean (around 0.15). `alignment` changes where an `option` stands on an
  `issue`, for good. `presence` is reserved.
- `towns` on an event or a `news_schedule` entry, and `budget_hints`, are accepted
  and change nothing. A headline reaches the towns its own `news[].towns` names.
- `weather` is one entry per day, repeating if shorter than the calendar.
- Day 1 is `start_date`. `--days N` plays the last N days up to the vote, so it is
  always reached, and then the aftermath; `--until-election` drops the aftermath.

Every round the calendar emits carries `day`, `date`, `weekday`, `beat` and
`label` on `round_started` (and `day`/`date` on `world_clock_tick`); the run
persists a rollup per day under `runs/<id>/days/` and its latest checkpoint
under `runs/<id>/checkpoints/` (`township run --resume <run_id>`).

### Friends in the next town

`cross_town_pairs` entries name exactly two residents of two different towns (display names, case-insensitive) and the backstory that explains why they know each other. Nobody belongs to two pairs:

```json
{
  "agents": ["Marcus Bell", "Rocco DiSanto"],
  "connection": "Rocco has sponsored Marcus's rec league since the coach arrived two years ago..."
}
```

Nobody talks to someone in another town: they go. On visiting nights (Wednesday and Saturday evenings of a campaign; the `gossip_rounds` of a quick plan) half of the pairs meet, taking turns at who does the traveling, at wherever the friend being visited would be. What a visitor hears they may repeat at home, and `cross_town_gossip` carries each side's words across the line. Three other things take a resident out of town: a routine stop there, a hosted event, and a [goal](#goals-become-errands) about somebody who lives there.

## Town JSON (`towns/<town-id>.json`)

One file per town; the filename stem is the town id and must match the agent directory
name under `agents/`. `GET /api/towns` serves the loader-validated payload (including
additional authored fields), so the frontend and backend share one coordinate/map
source. From `scenarios/millbrook-budget/towns/millbrook-village.json`:

```json
{
  "name": "Millbrook Village",
  "county": "Ashford County",
  "tagline": "Main Street and the old mill",
  "accent_color": "#7A9E7E",
  "map": {
    "kind": "tiled",
    "path": "assets/maps/millbrook-budget/millbrook-village.tmj",
    "preview_path": "assets/maps/millbrook-budget/millbrook-village-preview.png"
  },
  "demographics": { "population": 3850, "median_age": 51.2, "...": "..." },
  "character": "The old center: brick storefronts on Main Street...",
  "landmarks": [
    {
      "name": "Stillwater River",
      "x": 32, "y": 144, "width": 96, "height": 48,
      "color": "#7FA8C9",
      "type": "water",
      "description": "The river that turned the Harrow Mill's wheels for 121 years; slow, brown-green, and patient"
    }
  ],
  "color_theme": { "primary": "#7A9E7E", "secondary": "#5C7A60" }
}
```

What is read, and by what:

- **`tagline`, `county`** (optional) — the line under a town's name where a visitor chooses one, and the line on its postcard on the map. A tagline names places, not people or how they vote.
- **`accent_color`** (required) — the town's color on the wire (`Scenario.town_color`, in each resident's entry). Nothing on screen is painted in it: color is kept for what people stand for.
- **`landmarks[].name`** — where people are and where they talk. Routines put residents at landmarks, conversations happen between people at the same one, and memories and captions say so the way a neighbor would ("Tuesday, October 27, midday, at the Wheelhouse Diner, with Cass Malone"; "Nell ran into Marcus on Main Street"). `backend/core/places.py` puts a name into a sentence by the kind of place it ends in: Street, Park, River, Library.
- **`landmarks[].x`, `y`, `width`, `height`** — the ground a place covers, in the 1200×800 world it has to fit into. It is where people stand when they are there, how far others walk to join them, and the coordinates of an `agent_moved` event.
- **`landmarks[].type`** — what kind of place it is. The shipped packages use `building`, `church`, `housing`, `park`, `transport`, `road` and `water`; `civic` is known too. A road or a river never hosts an event, and a road or a park has no front door. Generated neighbors live in `housing`, and find work and lunch by the type of a place and by its name.
- **`landmarks[].role`** — optional. `"polling_place"` marks the one landmark
  where people vote. The map generator finds its front, and on the day the scene
  puts a sign, a ballot box and a roped line at the door, where residents come
  to vote. Banners on the wall take the color of the option in the lead once
  opinions are public. Without a `role` the generator falls back to a
  `civic`-typed landmark, then to a name containing "town hall" or "municipal".
- **`character`** — a sentence or two about the town, in the system prompt of every voice who lives there.
- **`demographics.population`** (required) — told to its residents, served by `GET /api/scenario`, and how busy the streets are. The generator scales the number of neighbors to it. The rest of `demographics` is yours.
- **`map`** — optional authored-map metadata. It must be exactly `kind: "tiled"`
  plus `assets/maps/<scenario-id>/<town-id>.tmj` and
  `assets/maps/<scenario-id>/<town-id>-preview.png`; the scenario loader rejects a
  mismatched scenario namespace or filename.

Without a `map`, the scene draws a small town from the landmark rectangles and
their types: streets, houses with a roof and a door, trees where there is a park
(`frontend/src/game/town/plainTown.ts`). That is how a new package looks on its
first day, and it is enough to watch a run in. With a `map`, the scene loads the
`.tmj` and the two pictures that stand beside it, `<town-id>.ground.webp` and
`<town-id>.roofs.webp`, painted for the season of the decision day. In another
season, or without the pictures, it paints the town from its tiles. Where a visitor
chooses a town they see `<town-id>-postcard.png`, from the same folder.

```bash
# one town's map and its preview
python3 -m scripts.mapgen.build_maps --scenario <scenario-id> --town <town-id> --preview
# every town of every package: maps, pictures, postcards and the district's own map
make maps
```

A town is laid out from its landmarks unless it has a layout of its own at
`scripts/mapgen/layouts/<scenario_id_with_underscores>/<town_id_with_underscores>.py`.
The [map-generation guide](../scripts/mapgen/README.md) has the layers and every piece
of the kit. A `coach` in a layout is a train: the scene runs it out over the nearer
edge of the map and back again (`frontend/src/game/town/Railroad.ts`). Stand it at a
platform and leave its way out clear. A town without a coach has no trains.

`color_theme`, a town's own `weather_schedule`, and a landmark's `description` and
`color` are read by nothing at run time (`color` still has to be there). Keep them if
they help you write. There is no sound to supply either. What a town sounds like is
made in the browser from its map, its hour and its weather; `ambient_sound`, which
older packages carry, is accepted and ignored.

## Option JSON (`options/<option-id>.json`)

What residents are told about an option, and what they argue with. Every key is optional. The first seven go into the seed briefing (`Scenario.build_full_context()`); the engine works with the other three. `summary` (or else `background`), `positions`, `facts` and `fraud_conviction` also go, cut down to a paragraph, into every prompt after that (`Scenario.what_is_known()`). Keep them short, and complete about real people: what a model does not find there, it makes up.

| Key | Used as |
|---|---|
| `name` | Section header (falls back to the manifest's `name`) |
| `party` | Header suffix `(...)` — falls back to the manifest's `group` |
| `background` or `summary` | "Background:" paragraph |
| `positions` | List of `{issue, stance}` bullets — the core of what residents learn |
| `facts` | Whatever else is on record, a sentence each, including what was looked for and not found. Nothing from after the day the scenario is set in. It has no argument of its own; it is there so that a resident who is asked about it does not make something up |
| `endorsements` | Comma-joined "Endorsements:" line |
| `fraud_conviction` | `{description}` rendered as a `NOTE:` line (NJ-11's Bond carries one) |
| `tradeoffs` | What the option costs, honestly. Reasons against it, when no `arguments` are authored |
| `alignment` | `{ "<issue-id>": -1..1 }` — where it stands on each issue |
| `arguments` | The reasons people give for and against it — see below |

Anything else in the file (`estimated_cost`, `label`, `sources`) is ignored by the engine; keeping it is still good practice, because it forces you to actually think the option through. `scenarios/millbrook-budget/options/greenway.json` is the model to copy: a multi-paragraph `background` with real history and grief in it, six `positions`, five `endorsements`, and honest `tradeoffs`.

### Arguments: the reasons people give

An argument is what a conversation turns on, what moves a listener, and what a change of mind cites. Everything a resident claims out loud is somewhere in this list or in their own persona file, so a reviewer can check all of it.

```jsonc
"arguments": [
  {
    "id": "eleven-minutes",            // cited as "roads.eleven-minutes"
    "issue": "roads",                  // a declared issue id
    "kind": "number",                  // story | number | record | principle (default)
    "short": "Eleven extra minutes",   // 32 characters at most: what a talk about it is about
    "claim": "With the bridge posted at eight tons, any fire engine crossing the river takes the Route 9 loop: about eleven extra minutes.",
    "say": [                           // 1 to 8 ways anyone in town might put it
      "The engine weighs nineteen tons. The sign says eight.",
      "If your kitchen's on fire, eleven minutes is the whole house."
    ],
    "ask": ["Is it really eleven minutes longer for the fire engine?"],
    "answers": {                       // what it answers, with lines written as the reply
      "roads.state-grant": ["We're on a waiting list. The fire won't be."],
      "bonds.levy-cut": ["Two hundred and forty dollars, or eleven minutes. I know which I'd want back."]
    }
  },
  { "id": "bill-stays", "issue": "debt", "against": true, "short": "The tax bill stays the same", "claim": "...", "say": ["..."] }
]
```

- `against: true` makes it a reason *not* to choose the option it sits under.
- `say` lines have no speaker: nothing about age, job, children or gender. Personas have their own lines for that (`says`, below). A line may be 170 characters; 60 reads better.
- Any `say` line may be the first thing anybody says, so it names its subject: "The bridge was three million. Now it's near seven", not "It was three million". Only `answers` may lean on what was just said, and then on the point, not on one way of putting it: a voice will have made it in words of its own.
- `ask` (up to 4) is the same thing as a question. Somebody who has not made up their mind opens with it, and somebody who wants to hear more about that reason asks it.
- A line about a death, a raid or an illness is heard as one. The engine goes by its words (`HEAVY` in `backend/community/grammar.py`), and nobody jokes right after it. If you write about something as hard in other words, read what follows it in a run.
- `answers` maps `"<option>.<argument>"` to replies. An empty list is allowed: the reply is then made in one of the `say` lines. A point nobody can answer is allowed too, and it will land.
- `subject` (optional) splits an issue whose arguments nobody would mention in the same breath.
- `after_news` holds an argument back until that headline has landed; `only` names the residents who ever raise it; `source` says where in the package the claim rests. For real people, claim nothing that is not in the package's own sources.

Be even-handed. Give every option about as many reasons for it and against it, and leave no side unable to answer the other. `township scenarios` prints the count and says where it is uneven. An option without `arguments` is given one per stated position and one per trade-off, which works and sounds like a brochure.

## Context extras (`context/*.json`) — optional

Every JSON file in `context/` loads into `Scenario.extras` keyed by file stem. Two stems get special rendering in the seed briefing:

- **`debate-excerpts.json`** — `{debate: {date}, exchanges: [{topic, tension_level, <speaker>_position, summary}]}`. Any key ending in `_position` is rendered as that speaker's reported position; `summary` becomes an explicitly labeled debate summary, without invented quotation marks (`key_quote`, in older packages, is read the same way). See `scenarios/nj11-2026/context/debate-excerpts.json`.
- **`logistics.json`** — `{race, election_day: {date, day_of_week}, early_voting: {dates}}` rendered as a LOGISTICS bullet list.

Other stems may contain any JSON object and sit in `extras` for custom use. A parse
error, a non-object root, or an invalid known shape is a load-time error; malformed
context is never silently skipped. `debate-excerpts` and `logistics` receive their
own Pydantic validation before the server can start.

## What if presets (`god-scenarios.json`) — optional

A JSON array of developments that have not happened, served by `GET /api/gods-view/scenarios` and offered on the **What if** page for a visitor to put to a live town:

```json
{
  "id": "mill-collapse",
  "name": "Storm Topples the Mill's East Wall",
  "description": "An overnight nor'easter drops the east wall of the Harrow Mill's weave room into the Stillwater...",
  "category": "safety",
  "expected_impact": "Greenway supporters split — 'stabilize now' versus 'the ruins are a liability'...",
  "affected_towns": ["millbrook-village", "harlow-crossing"],
  "effects": [
    { "issue": "heritage", "option": "greenway", "delta": 0.3 },
    { "issue": "windfall", "option": "greenway", "delta": -0.1 }
  ]
}
```

`name` and `description` are what a visitor reads, and `description` is what reaches the residents. `category`, `expected_impact` and `affected_towns` are for you and whoever reviews the package: write down what you expect before you see what happens. Nobody in town is told, and the app does not show it. `effects` (optional) is what it does to the case for each option, exactly as for a [headline](#issues-alignment-and-news-effects-the-influence-model); it decides how the neighbors take it, and everybody when no model is connected. Without it the development is filed by the words in it, like anything a visitor types, and helps whichever option stands most for that issue. That is often wrong: a pension fund that recovers is about debt, and it does not help the people who want to pay the debt down. Where two options stand for the same thing, give both the same push. Write developments that cut *across* your options rather than obviously boosting one — the interesting ones split a coalition.

## Demo replay cache (`demo/simulation_cache.json`) — optional

A recorded event log that lets anyone *watch* your scenario without running a simulation (or holding an API key). When present, it is the default source for `POST /api/simulation/replay`, appears in `GET /api/simulation/replay/available`, and plays in the terminal via `township replay --demo --scenario <id>`.

### Several recordings (`demo/manifest.json`) — optional

A package can ship more than one recording — the one-day deliberation and
the full campaign, say. List them in `demo/manifest.json`:

```json
{
  "feeds": [
    { "id": "one-day",  "file": "simulation_cache.json", "label": "Recorded deliberation, one day (Claude Sonnet)" },
    { "id": "campaign", "file": "campaign_cache.json",   "label": "21-day campaign (Claude Sonnet)", "flagship": true }
  ]
}
```

- `id` is a slug the player addresses with `?feed=<id>`; `file` is a cache
  in `demo/` with the same envelope as `simulation_cache.json`; `label` is
  what a visitor chooses it by, under **What to watch** in the strip at the foot
  of the page.
- The `flagship` feed (else the first) is the default and also answers at
  the classic `<id>.json` address, so older links keep working. Without a
  manifest the classic cache is the only feed.
- The static build (`make demo-build` → `frontend/scripts/stage-demo.mjs`)
  stages every feed as `<id>--<feed>.json`, whole and a day at a time, writes the
  global manifest with per-feed event and byte counts, and refuses a feed over
  the player's budget: 16,000 events or 10 MB. NJ-11's 21-day campaign, neighbors
  included, is 10,868 events and 7 MB. The player seeks it from checkpoints every
  500 events.
- Record a campaign feed with `make demo-cache SCENARIO=nj11-2026 DAYS=21
  PROVIDER=claude-cli` (the CLI's `township run … --demo-out`), which stamps
  the artifact envelope for you and rebuilds the story. The engine's
  deterministic mock is fine as a placeholder while a real recording is under
  way — say so in the label.

### The story (`demo/story/`, `demo/notes.json`), optional

A recording is thousands of events. `npm run story -- <id>` in `frontend/`
(`frontend/scripts/build-story.mjs`, Node 22.18 or newer) cuts each one into a story
per town, `demo/story/<feed>.<town>.json`, which the static build ships beside it. It
needs nothing but the recording. `demo/notes.json` is where a person improves on it:
premises, titles, captions, and which words to hear. Every quote is checked against
the recording and the build stops at one that is not there. A page of a quote may
begin with "… " to own up to words passed over in the middle of a sentence, and has to
where the recording itself says "[…]". Rebuild after changing a
recording or the notes; the tests and the staging script refuse a stale story. With
`--read <town-id>` the script writes nothing and prints that town's story of the
campaign (`--feed <id>` for another recording), to be read aloud.

### Before you publish a recording

Read it. Residents are played by a language model, and a model will now and then hand
a real person a vote they never cast or a sentence they never said. List what has to
go and run `python3 scripts/withhold.py --feed <cache> --list <list.json>`. It counts
what would be left out, and with `--write` leaves it out. A sentence left out becomes
"[…]", there and wherever else in the recording the same words stand, and the page
tells the reader why. A real name that should not be there can give way to a stand-in
in square brackets, such as "[our church]". A headline is the package's own text, so it
can be corrected: keep what the residents read and add what was wrong with it. Then cut
the stories again.

### What a cache must carry

Every current cache must carry the public-artifact envelope alongside `events`:

```json
{ "schema_version": 1, "privacy_version": 1, "events": [] }
```

Generate those fields with Township rather than copying them onto an old file. An
unversioned artifact may contain ordinary-looking speech, opinion reasoning, or
recap prose influenced by pre-boundary player chat; event-type filtering cannot
prove it safe. The API and CLI therefore refuse it, and the static-demo build fails
instead of publishing it. Regenerate legacy caches with the current version.

Record the one-day plan with the script rather than by hand:

```bash
python scripts/generate_demo_cache.py --scenario millbrook-budget --provider mock --allow-mock
python scripts/generate_demo_cache.py --scenario <your-id> --provider anthropic   # a real deliberation
```

The script runs a full headless simulation, stamps the current artifact schema and
privacy versions, minifies the public event log, and warns when the result exceeds
the 3 MB budget — pass `--trim` to bring an oversized cache back under it
(high-volume `agent_moved` events are dropped first, then long prose is truncated).
Private player state is never eligible for a demo cache. The script refuses the mock
provider unless you pass `--allow-mock` — mock caches are fine for CI and quick demos,
but a flagship cache should be a real deliberation. Both shipped scenarios include
one (`scenarios/nj11-2026/demo/`, `scenarios/millbrook-budget/demo/`).

## Personas (`agents/<town-id>/*.md`)

One markdown file per resident: YAML frontmatter (parsed by `backend/core/agent_loader.py` into the `AgentDefinition` of `backend/core/persona.py`) plus a markdown body that becomes the resident's base system prompt.

Required frontmatter keys: `name`, `town`, `description`, `age`, `occupation`, `household`, `income_bracket`, `language`, `political_registration`, `initial_lean`, `top_concerns`.

- `town` must match the directory the file sits in. The load fails when it does not, and on any key it does not know.
- `initial_lean` must be on the scenario's stance roster — an option id or the undecided id. A typo here fails the load, not just a test.
- `top_concerns`, in order, become the resident's issue weights: what they bring up, what moves them, and what others bring up with them.

Optional keys:

- `tools` (default `["Discuss", "FormOpinion", "ReactToNews"]`) — declarative; the engine selects the tool for each phase itself.
- `model` (default: the active provider's configured model) — optional model pin for this resident, resolved through the provider's model map. Omit it unless a resident intentionally needs a different model.
- `routine` — `[{time, location, activity}]`; locations should name real landmarks in the resident's town (lint requires ≥ 80% to resolve). People talk to whoever is standing near them, so two residents who ought to meet need a stop in common at a common hour. A stop whose activity opens with a weekday ("Tuesdays: coffee with Gordon") only happens that day. A stop written as `"<town-id>: <landmark>"` is a commute: for beats with talk or news the resident is present in that town (they converse there, hear its local headlines, and carry what they heard home), while seeds, opinions, ballots and the town tally always stay with the home town.
- `relationships` — `[{agent, type, strength, context}]`; targets may be display names (`"Gordon Tibbs"`) or derived ids (`"gordon-tibbs"`) and must resolve to a resident of the scenario. `type` is a word or two for what they are to each other, and is shown on their page. The line that introduces a talk knows `friend`, `old friend`, `neighbor`, `colleague`, `customer`, `mentor`, `elder`, `sparring partner` and `family`; for any other word it says that the two knew each other. `strength` (0–1) is how close they are, and so how often they stop for each other. An id is `name.lower().replace(" ", "-").replace(".", "")`; scenario loading rejects route-breaking delimiters/control characters and any duplicate derived id across towns.
- `idle_thoughts` — what goes through their head when nothing else is going on. It shows over them as a thought, and on their own page. A voice with no `says.arguments` also argues with whichever of these is about the same thing.
- `goals` — `{"round_0": "...", "round_1": "..."}`, in order, no more of them than `round_plan` has rounds. Each covers its own stretch of the run, however long that is, and is in the system prompt as `--- ON YOUR MIND ---` while it lasts.
- `issue_weights` — `{ "<issue-id>": weight }`, when the order of `top_concerns` does not say it.
- `persuadability`, `party_loyalty`, `media_diet`, `turnout`, `tier` — the traits of the influence model, [above](#issues-alignment-and-news-effects-the-influence-model).
- `can_vote` (default `true`) — `false` for a resident whose own story says they cannot. No ballot is ever cast or counted for them; the record notes what they would have chosen and says that that is what it is.
- `says` — their own words. See below.

The **body** is the persona itself, written in second person. The strongest reference is `scenarios/millbrook-budget/agents/millbrook-village/mill-widow.md` (Adele Pruitt): specific places, a speech tic ("mind you"), an honest internal conflict between her lean and two good counter-arguments, and concrete stakes ($58 more on this year's tax bill). Residents whose personas hold real tensions deliberate; residents built as mouthpieces make speeches.

### In their own words (`says`)

A written voice never speaks from a template. The mock says these lines as they stand. A real model is shown a few at a time, other ones after every talk, as the way this person sounds; in a visitor's chat it is shown more of them. Where a voice has no line for a moment, it nods.

```yaml
says:
  arguments:                       # "<option>.<argument>": their way of making that point
    roads.eleven-minutes:
      - "I've stood in a kitchen after eleven minutes. There isn't a kitchen."
  moves:                           # moments a conversation asks for
    hold: ["Copy all. My position hasn't changed."]
    stuck: ["I don't have a number for that. I'll get one."]
    listen: ["Didn't have that. Noted."]
    seek: ["{other} hit me with “{short}” and I had no response. What would you say?"]
  errands:                         # how they open the errand a goal sends them on
    round_3: { say: "You've got a pension case. Five minutes, and I'll hear all of it.", about: bonds.interest }
  news:                            # news id: their first words about it
    greenway-match: "Two million is two million. Does any of it hold up a bridge?"
```

The moments are `agree`, `disagree`, `concede`, `hold`, `stuck`, `asked`, `listen`, `ask`, `curious`, `sound_out`, `seek`, `return`, `own_up`, `kind`, `snap`, `storm_off`, `mend`, `accept`, `small_talk`, `part`, `settled`, `wavering`, `won`, `lost` and `outside`; `VOICE_MOMENTS` in `backend/core/persona.py` says what each is for. Some are said at more than one kind of moment, so a line has to fit them all:

- `listen` takes something in, and it also answers small talk. "Noted." does for both; "I didn't know the bridge was that bad" does not.
- `concede` grants a point. It is also what a voice says after something hard (a death, a raid). Keep it sober and about no point in particular, and write one without "you" in it.
- `asked` is for the What if page: somebody puts a piece of news to them, and none of their arguments is about it. It can be anything, a prize or a funeral, so the line does not joke, and does not say whether the news is good. "Let me read it slowly first" does for both. Write three, for a visitor who asks three things.
- `agree` is also said when the help they asked for is a question to ask back.
- `snap` has to fit after any argument, and `part` at any hour of the day.
- `kind` lets off somebody who has no answer, and somebody who has just said "you were right".
- `return` and `own_up` often follow the other person's words ("You said, '…'"), so they do not repeat them.
- `lost` is also for a voice who chose nobody. `outside` is said on the day of the vote by someone who cannot cast one.
- `seek` tells a friend what somebody said that had them stuck. `{other}` is who said it. `{short}` is what was said, word for word: whole sentences, 90 characters at most, without the last full stop. So the line quotes it, and says that somebody told them. These two are for `seek` alone.
- `{first}` is the name of whoever they are speaking to. It works at the moments that are always said to somebody: not in `agree`, `asked`, `concede`, `settled`, `wavering`, `won`, `lost` or `outside`, which are also thoughts or said to a visitor.

And for all of them:

- An argument a persona has lines for is one they hold, whatever their lean. Three to five make a person; a line for the other side's best point makes a better one.
- `agree`, `disagree`, `concede` and `return` come *before* a point, so keep them to a few words.
- Any line may be said to anybody: no "son" or "ma'am", nothing the other person has not said. A line may name somebody else in town. It is passed over while that person is standing there.
- 200 characters at most, and real people pause: short sentences.
- `tests/test_words.py` holds the shipped packages to a line for every moment, at least three arguments, and no line that two voices share (short answers excepted).

### Goals become errands

A goal that names somebody ("Ask Gordon plainly what paying down the debt saves") sends the resident to find them during that goal's stretch of the run, across the river if need be. `errands` gives them an opening line, the argument they came to hear about (`about`), and whom to find (`to`, a resident id) when the goal does not name them plainly. An errand about an argument that is still waiting for its headline waits too.

## Neighbors (`agents/<town-id>/_neighbors.json`) and `community.json` — optional

Voices are the hand-written personas: they speak through the model. A town of
six voices is a cast, not a community, so each town can also carry a
**neighbors tier** — 12–18 generated background residents (scaled by
population) who live in the influence ledger only:

- they never call the model in a run — no tokens, no cost, deterministic;
- they keep routines, go to work, meet and argue like anyone, in the scenario's
  own argument lines and the phrases of `backend/community/grammar.py` (inside a
  talk) and `remarks.py` (around one); every conversation they have is published;
- headlines land on their ledgers and one of them per town says a line;
- their opinion changes reach the wire only on a change of mind or a real
  swing in confidence, and each cites the ledger entries that caused it;
- they vote on the day (turnout is an authored trait); tallies count
  everyone, and `TownSummary.by_tier` keeps voices separable.

Generate them once and **commit the output** — the loader reads the file and
never generates:

```bash
township new-neighbors <scenario-id> --seed 7            # writes agents/<town>/_neighbors.json for every town
township new-neighbors <scenario-id> --per-town 14 --force
```

`--force` replaces the neighbors a package has. Their looks go from `cast.json`
with them, and the new ones have an ordinary look until you write them one. When
the package would not load without the old ones (a persona is friends with one of
them, say), the command tells you why and leaves every file as it was.

`_neighbors.json` is `{ "seed", "generator_version", "town", "neighbors": [...] }`.
Each neighbor has the required keys `name`, `age`, `occupation`, `household`,
`income_bracket`, `language`, `political_registration`, `initial_lean`,
`top_concerns` (2–3), `routine` (`[{time, location, activity}]`, locations are
the town's landmarks or `"<other-town>: <landmark>"` for commuters), and the
optional keys `home`, `workplace`, `routine_template`, `relationships`,
`idle_thoughts`, `turnout`, `persuadability`, `party_loyalty`, `issue_weights` and
`media_diet`, which has no effect here. Unknown keys fail the load. Ids are derived
from names like any persona and must stay unique across the whole scenario; the
generator avoids every voice and every earlier town's neighbors, and the same seed
reproduces the same file byte for byte (`tests/test_neighbors.py` pins this).

`community.json` (optional) steers the generator per town. Without it every stance
is as likely as another, and names come from one pool of
`backend/community/defaults.json`:

```json
{
  "towns": {
    "dover": {
      "lean_mix":        { "mejia": 0.40, "hathaway": 0.18, "bond": 0.03, "undecided": 0.39 },
      "name_pools":      { "hispanic": 0.7, "anglo": 0.14, "african_american": 0.08, "italian_american": 0.05, "polish_american": 0.03 },
      "commute_targets": ["parsippany: Corporate Park"],
      "small_talk":      ["The bells at St. Mary's were four minutes late."]
    }
  }
}
```

- `lean_mix` — the authored prior for the background population, allocated by
  quota so a town of twelve keeps its mix; a neighbor's concerns are then
  drawn tilted toward the issues their option owns (`options/*.json`
  `alignment`), so the ledger's seed agrees with the drawn lean.
- `name_pools` — weights over the ancestry-keyed name pools in `defaults.json`
  (which also pick the neighbor's language).
- `commute_targets` — `"<town-id>: <landmark>"` workplaces in other towns for
  the commuting occupations; they must resolve.
- `occupations` (optional) — restrict the occupation titles used in a town.
- `small_talk` (optional) — what this town's neighbors say when nothing is at
  stake. It has nothing to do with the vote, and no line assumes who is speaking.
  What comes back is something that fits after anything.

`lean_mix` and `name_pools` may also stand at the top level, for the towns that have
none of their own.

What people say about their work stands beside the work in
`backend/community/defaults.json`. A new entry in `occupations` needs `small_talk`: a
few things that happen in that line of work, each with what comes back.

```json
["We lost the forklift key for two hours. It was in the forklift.", ["Where else would it be?"]]
```

A new activity in `templates` needs a line or two to leave by, in `partings`, under
the activity's exact words (`"Lunch break": ["My break's about up."]`). Without them
a neighbor has only what anybody would say; `tests/test_words.py` fails when somebody
in a shipped package is left that way.

Neighbors are fictional composites. Their generated system prompt says so, and
`RESPONSIBLE_USE.md` applies to them exactly as it does to the voices.

## What residents look like (`cast.json`) — optional

```json
{
  "looks": {
    "dana-whitcomb": { "skin": 2, "hair": "ponytail", "hairColor": "darkbrown", "top": "jacket", "topColor": "brick", "prop": "toolbox" }
  },
  "partners": {}
}
```

People are painted from a few words, never from an image. `looks` has an entry for a
resident, by id; `partners` is the second person of a persona written as a couple.
Only `skin` (1 to 8) is required. The others are `hair`, `hairColor`, `facialHair`,
`eyewear`, `headwear`, `top`, `topColor`, `bottom`, `bottomColor`, `accent`, `prop`,
`build`, `height` and `elder`, and `backend/core/looks.py` lists the words each one
takes. An entry for nobody in the package fails the load. Anyone without one gets an
ordinary look from their age and their work, the same every time.

## Worked example: the Millbrook manifest

`scenarios/millbrook-budget/scenario.json`, annotated section by section. (Long prose strings are trimmed here — read the real file for the full text.)

```json
{
  "id": "millbrook-budget",
  "title": "The Millbrook Surplus",
  "question": "Millbrook has a one-time $12M surplus from the sale of the old mill property. What should it fund?",
```

No `kind` field — it defaults to `"vote"`, so the UI talks about a town vote, not an election. The `question` is a genuine three-way tradeoff, which matters more than anything else in the file: a scenario with an obviously correct answer produces five rounds of agreement.

```json
  "options": [
    { "id": "greenway", "name": "The Riverwalk Greenway", "label": "Greenway",
      "color": "#3E8E5A", "group": "invest",   "data_file": "options/greenway.json" },
    { "id": "roads",    "name": "Fix It First",           "label": "Roads & Bridge",
      "color": "#B0713A", "group": "maintain", "data_file": "options/roads.json" },
    { "id": "bonds",    "name": "Pay Down Debt",          "label": "Debt & Taxes",
      "color": "#5A6FA8", "group": "retire",   "data_file": "options/bonds.json" }
  ],
  "undecided": { "id": "undecided", "label": "Undecided", "color": "#C9C2B4" },
```

These three ids — plus `undecided` — are the complete stance roster. They become the `FormOpinion` enum, the color buckets on every chart, and the values `initial_lean` must use. `group` here is a philosophy (`invest`/`maintain`/`retire`) rather than a party; it's free-form.

```json
  "dates": {
    "decision_day": "2026-11-03",
    "prose": "Special Town Meeting: Tuesday, November 3, 2026, 7:00 PM, in the Harlow Elementary School gymnasium — the only room in town that holds everybody. ..."
  },
  "context_md": "In June, Millbrook sold the 38-acre upland campus of the old Harrow Woolen Mill ... Whatever passes, the mill only gets sold once. There is no second $12 million.",
  "context_short_md": "Millbrook netted a one-time $12M from selling the old Harrow Mill property ... One room, one night, one vote — and no second windfall.",
```

`context_md` rides along on *every single prompt of a written voice*, so it earns its length: it frames the stakes and sketches all three options in one pass. `context_short_md` is the three-sentence version for a visitor's chat, where the persona and the conversation so far are doing most of the work. Both are read by everybody, so neither calls the reader a voter if somebody in the cast cannot vote.

```json
  "round_plan": [
    { "round": 0, "phases": ["seed"],               "clock": "08:00", "news_ids": [] },
    { "round": 1, "phases": ["converse", "news"],   "clock": "10:00", "news_ids": ["bridge-estimate"] },
    { "round": 2, "phases": ["converse", "news"],   "clock": "13:00", "news_ids": ["greenway-match"] },
    { "round": 3, "phases": ["converse", "news"],   "clock": "16:00", "news_ids": ["pension-warning"] },
    { "round": 4, "phases": ["converse", "opinion"], "clock": "19:00", "news_ids": [] }
  ],
```

A deliberate dramaturgy: each middle round lets residents talk *first*, then drops one news beat — and each beat strengthens a different option (`bridge-estimate` → roads, `greenway-match` → greenway, `pension-warning` → bonds). Note that rounds 1–3 have no `opinion` phase: opinions crystallize once, at the end, after everything has landed. NJ-11 makes the opposite choice (opinion checks at rounds 2, 3, and 4) so you can watch trajectories move.

```json
  "news": [
    { "id": "bridge-estimate", "headline": "Engineering Report Doubles Main Street Bridge Repair Estimate to $6.8M", "description": "..." },
    { "id": "greenway-match",  "headline": "Anonymous Donor Pledges $2M Match for the Riverwalk Greenway",          "description": "..." },
    { "id": "pension-warning", "headline": "State Comptroller Warns Towns: Pension Fund Returns 'Overstated'",       "description": "..." }
  ],
```

Descriptions are written like wire copy with concrete numbers and named places ("Engine 2 and the school buses must now detour the Route 9 loop, adding roughly eleven minutes"). Residents react to specifics; vague news gets vague reactions.

```json
  "cross_town_pairs": [
    { "agents": ["Adele Pruitt", "Cass Malone"],  "connection": "Their husbands ... worked side by side at the Harrow Mill for eighteen years. ..." },
    { "agents": ["Marcus Bell", "Rocco DiSanto"], "connection": "Rocco has sponsored Marcus's rec league since the coach arrived two years ago ..." }
  ],
  "weather_schedule": ["clear", "cloudy", "rain", "clear", "clear"],
  "gossip_rounds": [2, 3],
  "town_order": ["millbrook-village", "harlow-crossing"]
}
```

Two friendships that cross the river. The first pair meets in round 2 and the second in round 3, one of them going to see the other. Five weather entries for five rounds. `town_order` puts the Village first everywhere towns are listed. (The real file goes on with `issues` and a ten-day `campaign`, both described above.)

## Creating a scenario

1. **Scaffold it.** `make install` installs the `township` CLI (`backend/cli.py`). With `uv` it is in `.venv`: activate that environment, or write `uv run township`. Then:

   ```bash
   township new-scenario harbor-bridge
   ```

   creates `scenarios/harbor-bridge/` with a two-option manifest, one town, and two personas (with a relationship between them) — a package that loads and lints out of the box; the command verifies the load before declaring success. Prefer copying `scenarios/millbrook-budget/` wholesale when you want a fuller starting point.
2. **Rewrite the manifest.** Edit `id`, `title`, `question`, `options`, `dates`, `responsible_use`, and both context blocks first. Get the question right before writing anything else — every persona and news beat hangs off it. A scenario with an obviously correct answer produces five rounds of agreement.
3. **Write the towns.** One `towns/<town-id>.json` each. The world is a 1200×800 canvas; place 8–10 landmarks with the fields shown above, including at least the places your personas' routines will name. Leave `map` out and the scene draws a plain town from them, or generate the art and add the exact metadata block described above.
4. **Write the option files.** One `options/<id>.json` per option with `background`, `positions`, `endorsements`, `tradeoffs`, and the `arguments` people will actually have. If you can't write honest reasons against an option, it isn't really an option. `township scenarios` tells you when one side has been given more to work with than another.
5. **Write the personas.** `agents/<town-id>/<slug>.md` — `township new-agent harbor-bridge <town> --name "Jane Doe"` drops a skeleton with valid frontmatter, its routine grounded in that town's real landmarks, and prints the valid `initial_lean` stances. Give every resident an `initial_lean` on your roster, concerns that overlap with *some* neighbors (that's what they'll talk about), and at least one reason to doubt their own lean. Then give them words (`says`): a persona without any borrows the scenario's lines and is quieter for it.
6. **Script the rounds.** Order phases per round; attach news ids; set `gossip_rounds` and `weather_schedule` (one entry per round).
7. **Optionally** add a `campaign`, neighbors (`township new-neighbors harbor-bridge`), a `cast.json`, `god-scenarios.json` presets, `context/` extras, and a recording in `demo/`.
8. **Run it — no API keys needed.** Under the mock a package always tells the same story, down to the conversation ids:

   ```bash
   township run --scenario harbor-bridge --provider mock     # headless: prints rounds, the count, the recap
   township serve --scenario harbor-bridge --provider mock   # the API server on :8001
   ```

   (`township serve` is `SCENARIO=<id> python -m uvicorn backend.main:app --port 8001` with the env set for you; kick a run with `curl -X POST localhost:8001/api/simulation/start -H 'content-type: application/json' -d '{}'`.) Then open the frontend (`cd frontend && npm run dev`) and watch it play out before spending a cent on real model calls.

## Validation

Two layers, both cheap to run.

**Load-time errors** — `load_scenario()` refuses to start on a broken package. You'll hit these immediately on server boot (or in any test that loads your scenario):

- `scenario.json not found in ...` — missing manifest
- `scenario id '...' must match its directory name '...'`
- `scenario '<id>' has no towns/*.json files`
- `unknown phases [...]; valid phases: [...]`
- `clock must be 'HH:MM' (24h), got ...`
- `round_plan rounds must be unique and 0-based contiguous`
- `a scenario needs at least one option` / `duplicate option ids`
- `a cross-town pair needs exactly 2 agents`
- `round N references unknown news ids [...]`
- `persona initial_lean not on the stance roster [...]` — listing every offending `town/name`
- `argument '...' is about unknown issue ...`, `answers unknown arguments: [...]`, `waits for unknown news ...`
- `'<name>': says.arguments names unknown [...]`, `unknown moments in says.moves: [...]`
- `resident '<name>' has goals for unknown rounds: [...]`
- `cast.json describes unknown residents: [...]`

**Persona lint** — `tests/test_persona_lint.py` automatically covers every directory under `scenarios/` that has a `scenario.json` and an `agents/` dir. It checks that every persona parses, every `initial_lean` is valid, the directories under `agents/` match `towns/*.json` files, relationship targets resolve to residents, and ≥ 80% of routine locations name real landmarks:

```bash
python -m pytest tests/test_persona_lint.py -q     # just the lint
make test                                           # full suite, no API keys needed
```

Your scenario participates the moment the directory exists — no registration step. For a health check, `township scenarios` lists every package under `scenarios/` with its towns, residents and rounds, how many reasons each option has been given for and against, and which way its headlines push — and prints `INVALID: <error>` for any package that fails to load.

## A note on responsible scenario authorship

Township ships a disclaimer with every scenario, and scenario authors are the first line of its design commitments (fictional residents, sourced public figures, no live-election influence). The block below is quoted verbatim from [RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md) — read the whole document before publishing a scenario about a real election:

> **Township is a simulation, not a poll.** Its outputs do not measure real public opinion and must never be presented as if they do.
> **The residents are fictional composites**, informed by public demographic data. No real resident is depicted.
> **Real public figures are represented through public source material**, summarized where necessary; verify the scenario's cited sources before relying on any claim.
> **Every output is an LLM artifact**, shaped by who wrote the personas and by the model's own biases.
