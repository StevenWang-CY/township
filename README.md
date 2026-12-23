<h1 align="center">
  <a href="https://stevenwang-cy.github.io/township/">
    <img src="docs/media/cover.png" width="100%" alt="Township. Put a question to a small town. The smoke from two chimneys curls up into the evening sky as an opening quotation mark, and two little houses after the name close it. Below, neighbors stand talking under the street lamps. A simulation, not a poll.">
  </a>
</h1>

<p align="center">
  Put a civic question to a small town.<br>
  <strong>Watch its people talk it over, disagree, and change their minds.</strong>
</p>

<p align="center">
  <a href="https://stevenwang-cy.github.io/township/"><strong>Visit the town</strong></a>
  ·
  <a href="docs/README.md">Read the docs</a>
  ·
  <a href="CONTRIBUTING.md">Add a resident or a scenario</a>
</p>

<p align="center">
  <a href="https://github.com/StevenWang-CY/township/actions/workflows/backend.yml"><img alt="Backend CI" src="https://github.com/StevenWang-CY/township/actions/workflows/backend.yml/badge.svg"></a>
  <a href="https://github.com/StevenWang-CY/township/actions/workflows/frontend.yml"><img alt="Frontend CI" src="https://github.com/StevenWang-CY/township/actions/workflows/frontend.yml/badge.svg"></a>
  <a href="https://github.com/StevenWang-CY/township/actions/workflows/smoke.yml"><img alt="Zero-key smoke test" src="https://github.com/StevenWang-CY/township/actions/workflows/smoke.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-C4A35A"></a>
  <a href="https://stevenwang-cy.github.io/township/"><img alt="Static demo" src="https://img.shields.io/badge/demo-live-3E8E5A"></a>
</p>

Township is an open-source engine for making civic deliberation visible. A
folder of JSON and Markdown gives it a question, a set of choices, a few towns
and the people who live in them. They go to work, meet at the diner, argue about
it, carry a good point home, and some of them change their minds. You can watch
it happen, follow one person through it, or read the whole record afterwards.

It is made for research, teaching, media literacy and agent development, and it
is easy to take apart: residents are Markdown, scenarios are JSON, every run is
a portable event log, and a deterministic mock plays the whole thing with no
API key.

> [!IMPORTANT]
> **Township is a simulation, not a poll.** Its output does not measure public
> opinion and must never be presented as if it did. The residents are fictional
> composites and their words are written by a language model. Read
> [Responsible Use](RESPONSIBLE_USE.md) before building or publishing a scenario
> about real people.

<p align="center">
  <a href="https://stevenwang-cy.github.io/township/">
    <img src="docs/media/hero.webp" alt="A recorded campaign in Dover, New Jersey, playing by itself. The date, Friday, March 27, lifts like mist and the street wakes up. On the station platform Carlos tells Esperanza what his insurance is about to cost; what she answers stays with him as a small light, and the ring he stands in turns blue. The lamps come on and threads show who listened to whom. On election day Esperanza walks up to the ballot box, and at nine o'clock the town counts." width="896">
  </a>
</p>

<table>
  <tr>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/02-talk.png" alt="Esperanza listens to Carlos on the platform at Dover station. A card over his head shows what he is saying, and the page beside the town has the whole of it under the title The number that kept Carlos awake."></a></td>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/03-turn.png" alt="Carlos stands under a station lamp in a ring that has just turned blue. The page says he went from undecided to Mejia, and gives two reasons: one after talking with Esperanza, one after talking with Keisha."></a></td>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/04-threads.png" alt="All of Dover at dusk. Dotted threads join the people who listened to each other that day, and the page puts them into words: Carlos and Miguel listened to Tom."></a></td>
  </tr>
  <tr>
    <td align="center"><strong>Somebody makes a point</strong><br><sub>People walk over to each other and say what is on record, at the place where it was said.</sub></td>
    <td align="center"><strong>A mind changes</strong><br><sub>Every change names who caused it, where, and in which words. You can go back and hear them.</sub></td>
    <td align="center"><strong>The day adds up</strong><br><sub>At the end of it, the threads show who took what from whom, all across town.</sub></td>
  </tr>
  <tr>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/09-map.png" alt="The district painted as country, with hills, a river, a lake and a railway. Dover, Parsippany-Troy Hills, Randolph and Montclair each stand on their own square with their own landmarks. A card beside the map tells who Dover's story is about."></a></td>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/10-ledger.png" alt="The ledger opens with one sentence: on April 16, 64 of the 84 residents voted, 46 for Mejia, 17 for Hathaway and one for Bond. Under it run 84 threads, one for each resident, from the first day to the last. Where one crosses, somebody changed their mind."></a></td>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/demo-player/06-vote.png" alt="Esperanza stands beside the ballot box outside the library, early on election day. The caption says that she voted at seven in the morning, with Miguel in mind."></a></td>
  </tr>
  <tr>
    <td align="center"><strong>Go to another town</strong><br><sub>The same days went by there, with other people in them.</sub></td>
    <td align="center"><strong>Read the ledger</strong><br><sub>One thread for each resident, from the first morning to the count.</sub></td>
    <td align="center"><strong>Stay for the vote</strong><br><sub>They walk to the polls, stand in line and vote one at a time. Then the count comes in.</sub></td>
  </tr>
  <tr>
    <td width="33%" align="center"><img src="docs/media/live/talking.png" alt="A visitor has walked up to Maria Santos outside the old factory. Asked what worries her most about health coverage, she answers in her own words, and the page suggests what else to ask her."></td>
    <td width="33%" align="center"><img src="docs/media/live/asked.png" alt="The What if page: health insurance premiums go up another 20 percent. All 84 residents stand in a crowd, sorted by how they took it: 70 anxious, ten indifferent, four confused."></td>
    <td width="33%" align="center"><a href="https://stevenwang-cy.github.io/township/?scenario=millbrook-budget"><img src="docs/media/scene/millbrook-village-day.png" alt="The whole of Millbrook Village from above, in autumn: a river, the ruin of a mill, a white town hall, rows of houses and orchards."></a></td>
  </tr>
  <tr>
    <td align="center"><strong>Move in and talk to them</strong><br><sub>They answer in their own voice, remember you, and warm to you, or don't.</sub></td>
    <td align="center"><strong>Ask "what if"</strong><br><sub>Put a headline in front of the whole district and hear what each person makes of it.</sub></td>
    <td align="center"><strong>Swap the folder</strong><br><sub>Millbrook decides how to spend twelve million dollars, on the same engine.</sub></td>
  </tr>
</table>

## Try it in two minutes

You need Python 3.11 or newer and Node 20.19, 22.12 or 24 (or a later release of those).

```bash
git clone https://github.com/StevenWang-CY/township.git
cd township
make install
SCENARIO=millbrook-budget make demo
```

Open [localhost:8001](http://localhost:8001). That builds and serves the whole
app with the deterministic mock: offline, free, no `.env` file. Use `make dev`
for hot reload on ports 8001 and 5173. If [`uv`](https://docs.astral.sh/uv/) is
installed, `make install` follows the committed lock exactly; pip works too.

Prefer the terminal? `make install` also installs the `township` command. With `uv`
it is in `.venv`: activate that first (`source .venv/bin/activate`), or write
`uv run township`.

```bash
township run --scenario millbrook-budget --provider mock
```

A run can be a single day of talk or a whole campaign: three weeks of mornings,
middays and evenings, a debate night, election day and the morning after.

```bash
# on your Claude subscription, no API key (Claude Code installed and logged in)
LLM_PROVIDER=claude-cli township run --scenario nj11-2026 --preset campaign --days 21
# the same campaign on the free deterministic engine, in seconds
township run --scenario nj11-2026 --preset campaign --days 21 --provider mock
# pick up a long run that stopped (a usage limit, a budget, a closed laptop)
township run --resume <run_id>
```

A finished run prints a recap and leaves its event log and summary in
`runs/<run_id>/`. Two more commands worth knowing:

```bash
township scenarios                          # every package, and how even-handed it is
township replay --demo --scenario nj11-2026 # a recording, in the terminal
```

The [hosted demo](https://stevenwang-cy.github.io/township/) is a player for
recorded runs. It makes no model calls. Moving in, talking to residents, asking
"what if" and starting a campaign need a server of your own. The Python wheel is
the engine and the CLI without the web app; use this checkout or the Docker image
for everything.

## What there is to do

| | |
|---|---|
| **The town** | Each recording plays as a story, scene by scene, in the town where it happened, with a caption for what happened and a card for what was said. Take the camera whenever you like; the story goes on without it. Residents keep their hours, the weather turns, the lamps come on, and there is sound if you ask for it. |
| **A resident** | Everybody has a page: who they are, how they got to where they stand, who they talk to, and what they have said. |
| **The map** | The district as country: hills, a river, the railway, and each town's own landmarks. Take the road or the train to another town. |
| **The ledger** | How a district made up its mind, one thread for each resident. Follow one person and the whole page follows them. |
| **The news** | Every headline that reached town, and what everyone made of it. On a server of your own the page is called **What if**, and you can write one yourself. |
| **Your own campaign** | Start one from any page, set the pace, skip a day, stop, and go on with it later. Watch it from the street, or from the ledger while it is being lived. |

It works with a mouse, a keyboard or a thumb, and with reduced motion, high
contrast and larger text.

## How it works

```mermaid
flowchart LR
    P["Scenario package<br/>JSON + Markdown"] --> O["Engine<br/>towns run in parallel"]
    O <--> L["Language model<br/>or deterministic mock"]
    O --> E["Typed event stream"]
    E --> W["React + Phaser<br/>town, map, ledger"]
    E --> R[("Portable run<br/>events, summary, recap")]
    R --> Q["Replay"]
    Q --> E
```

Live, recorded and headless runs are the same events. Pydantic models in the
backend mirror a TypeScript union in the frontend, and a contract test keeps the
two from drifting apart.

**Nothing moves anyone off stage.** Whatever pushed a resident was said out loud,
in front of them, at a place where they were standing, in a talk a viewer could
have watched. That one rule sits under the social model:

- **Meeting.** Routines, events and errands put everybody somewhere. People turn
  to someone nearby because they know them, owe them an answer, or are curious.
  A third may drift in and listen.
- **Arguing.** Somebody raises their best reason. The other has an answer, grants
  the point, or has nothing to say to it, and takes it home.
- **Changing.** Every argument they hear and every headline moves their view of
  the choices a little: less each time it is repeated, and less once somebody
  has answered it. Nobody settles on something new on one person's word.
- **Saying why.** Each change of mind cites its causes, and the engine checks
  them against what that person actually heard.

The hand-written **voices** speak through the model. The generated **neighbors**
run on the same rules without ever calling one, so a district of eighty-four
costs what its twenty-six voices cost. The engine does not know which choice is
which: a test relabels them and expects the mirrored run.

The [architecture guide](docs/architecture.md) covers the prompts, the wire
contract, persistence, cost and every module. The
[design language](docs/design-language.md) covers how it should look, move and
speak.

## Make a town of your own

```bash
township new-scenario school-boundary-vote
township new-agent school-boundary-vote townsville --name "Maya Brooks"
township run --scenario school-boundary-vote --provider mock
```

```text
scenarios/school-boundary-vote/
├── scenario.json              # the question, the choices, the days, the news
├── towns/*.json               # places, routines' stops, landmarks
├── options/*.json             # positions, arguments and their answers, sources
├── agents/<town>/*.md         # the people, one Markdown file each
├── context/*.json             # logistics or other shared evidence
└── god-scenarios.json         # headlines to try under "What if" (optional)
```

An election, a budget, a zoning hearing, a school boundary: the engine never
learns the names of your towns or choices. Start with the
[scenario format](docs/scenario-format.md), the
[guide to writing a resident](docs/persona-authoring.md), or the annotated
[persona template](docs/persona-template.md).

### Meet a few residents

Written as people, not as rows in a table. The portraits are painted by the same
code that draws them in the street.

<table>
  <tr>
    <td align="center"><img src="docs/media/residents/carlos-restrepo.png" alt="Carlos Restrepo" width="72"><br><sub>Carlos<br>Restrepo</sub></td>
    <td align="center"><img src="docs/media/residents/maria-santos.png" alt="Maria Santos" width="72"><br><sub>Maria<br>Santos</sub></td>
    <td align="center"><img src="docs/media/residents/miguel-hernandez.png" alt="Miguel Hernandez" width="72"><br><sub>Miguel<br>Hernandez</sub></td>
    <td align="center"><img src="docs/media/residents/rosa-chen.png" alt="Rosa Chen" width="72"><br><sub>Rosa<br>Chen</sub></td>
    <td align="center"><img src="docs/media/residents/jordan-williams.png" alt="Jordan Williams" width="72"><br><sub>Jordan<br>Williams</sub></td>
    <td align="center"><img src="docs/media/residents/vikram-iyer.png" alt="Vikram Iyer" width="72"><br><sub>Vikram<br>Iyer</sub></td>
    <td align="center"><img src="docs/media/residents/jen-russo.png" alt="Jen Russo" width="72"><br><sub>Jen<br>Russo</sub></td>
    <td align="center"><img src="docs/media/residents/mike-brennan.png" alt="Mike Brennan" width="72"><br><sub>Mike<br>Brennan</sub></td>
    <td align="center"><img src="docs/media/residents/frank-deluca.png" alt="Frank DeLuca" width="72"><br><sub>Frank<br>DeLuca</sub></td>
  </tr>
</table>

## Providers

Set `LLM_PROVIDER`, or leave it unset and Township looks for a configured
credential, then an installed `claude` CLI, and falls back, loudly, to `mock`.

| Provider | `LLM_PROVIDER` | Credential or endpoint |
|---|---|---|
| Deterministic mock | `mock` | None |
| Claude subscription (Claude Code CLI) | `claude-cli` | No API key: Claude through your subscription and the local `claude` CLI. `CLAUDE_CLI_MODEL` defaults to `claude-sonnet-5` |
| AWS Bedrock | `bedrock` | `AWS_BEARER_TOKEN_BEDROCK` or the standard AWS credential chain |
| Anthropic API | `anthropic` | `ANTHROPIC_API_KEY` |
| OpenAI API | `openai` | `OPENAI_API_KEY` |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` |
| Ollama | `ollama` | Local OpenAI-compatible endpoint |
| LM Studio | `lmstudio` | Local OpenAI-compatible endpoint |

`claude-cli` keeps to four concurrent processes (`LLM_MAX_CONCURRENT`) and pauses
on a usage limit instead of failing the run. Source installs and the Docker image
include the OpenAI client; a plain wheel needs `pip install 'township[openai]'`
for the last four. Concurrency, model IDs, prompt caching, CORS and deployment
are in [Deployment](docs/deployment.md) and [`.env.example`](.env.example).
Secrets belong in environment variables and nowhere else.

## Included scenarios

| Scenario | Who lives there | What ships |
|---|---:|---|
| **The Millbrook Surplus** | 8 voices + 30 neighbors · 2 towns | A fictional vote on a one-time $12M surplus: a ten-day town-meeting campaign recorded with Claude Sonnet (the default recording) and a one-day replay on the mock |
| **NJ-11 Special Election** | 26 voices + 58 neighbors · 4 towns | A retrospective of the certified April 2026 race: a 21-day campaign recorded with Claude Sonnet (the default recording) and a one-day replay on Bedrock, with its published error analysis |

Neighbors are generated composites committed as scenario data
(`agents/<town>/_neighbors.json`, made from `community.json` by
`township new-neighbors`).

### What the shipped recordings are

**The NJ-11 campaign**, 21 days, played by Claude Sonnet through the Claude Code
CLI on a subscription: **10,868 events** and **1,036 conversations** over **61
beats**, from **3,367 model calls** and **58,369,460 metered tokens**, which the
provider prices at an API-equivalent **$216.64** (the run itself cost nothing
beyond the subscription). Of 84 residents, **64 cast a ballot** (46 Mejia, 17
Hathaway, 1 Bond) and **20 did not**. On the morning of day 13 a transient CLI
error cost three to six residents in each town their turn in two beats; the
engine carried them forward and nobody failed the run.

**The NJ-11 day**, on Bedrock: **883 events**, **405 model calls**, **1,501,405
tokens**, **no failed residents**, **$7.33** including the recap. Its 26 people
ended at 19 Mejia, 5 Hathaway, 0 Bond and 2 undecided.

**The Millbrook campaign**, ten days, recorded like the first: **1,770 events**,
**133 conversations**, **447 model calls**, **8,025,566 metered tokens** (an
API-equivalent **$31.04**). At the town meeting 26 of 38 residents voted: 17 for
roads and the bridge, 5 for the greenway, 4 for paying down debt.

These are **what characters did, not votes, percentages, a sample or a
forecast**. The [NJ-11 retrospective](docs/nj11-retrospective.md) sets the
one-day run beside the certified result and documents selection bias, drift
toward consensus, blindness to turnout, and where the simulation was wrong. Every
event log is [committed with its scenario](scenarios/), so the claims can be
checked.

The recordings predate the current social engine, which was reworked after they
were made. The candidates in NJ-11 are real people, so every line about them has
since been read against the public record. What was false or could not be confirmed
is left out and marked “[…]”, and a headline that got something wrong carries its
correction. [Responsible Use](RESPONSIBLE_USE.md) says how that is done, and
[`scripts/withhold.py`](scripts/withhold.py) does it.

## Repository map

| Path | What is there |
|---|---|
| `backend/simulation/` | The day's beats, who is where, who meets, how a talk goes, what it does to people, the campaign calendar, checkpoints, replay, recap |
| `backend/community/` | The neighbors: how they are made and how they talk |
| `backend/core/` | Domain models, scenario and persona loading, the wire contract, storage, the event bus |
| `backend/providers/`, `backend/routes/` | The model adapters; the REST and WebSocket API |
| `frontend/src/game/` | The town itself: maps, people and how they walk and gesture, light, weather, traffic, the camera |
| `frontend/src/demo/`, `frontend/src/lib/story/` | The player, and how a recording becomes a story |
| `frontend/src/components/` | The pages around the town: the story, the map, the ledger, What if, a resident's page |
| `frontend/src/lib/sound/` | The sound of the town, synthesized as you listen |
| `scripts/mapgen/` | The painted art kit, the town layouts and everything that builds maps from them |
| `scenarios/<id>/` | Everything about a particular question, its towns and its people |
| `tests/`, `frontend/e2e/` | The offline backend suite; the browser tests |

## Documentation

- [Documentation index](docs/README.md): the shortest route to every guide
- [Architecture](docs/architecture.md) · [API](docs/api.md) · [Deployment](docs/deployment.md) · [Design language](docs/design-language.md)
- [Scenario format](docs/scenario-format.md) · [Writing a resident](docs/persona-authoring.md)
- [FAQ](docs/faq.md) · [Roadmap](ROADMAP.md)
- [Responsible Use](RESPONSIBLE_USE.md) · [Security](SECURITY.md)
- [Third-party art and font notices](THIRD_PARTY_NOTICES.md)

## Contributing

A resident is the best first contribution: it needs empathy and local texture,
not Python. Scenarios add whole new civic worlds, and work on the engine,
research, frontend, art, accessibility and documentation is just as welcome.

Read [CONTRIBUTING.md](CONTRIBUTING.md), pick a
[`good first issue`](https://github.com/StevenWang-CY/township/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22),
or propose a [new resident](https://github.com/StevenWang-CY/township/issues/new?template=new_persona.yml)
or [scenario](https://github.com/StevenWang-CY/township/issues/new?template=new_scenario.yml).
The [Code of Conduct](CODE_OF_CONDUCT.md) applies everywhere.

## Citation, license and provenance

Township is released under the [MIT License](LICENSE). Cite the software with
[`CITATION.cff`](CITATION.cff). Academic work building on its generative-agent
architecture should also cite Park et al., *Generative Agents* (UIST 2023), as
recorded there.

Vendored and derived pixel art stays under its own licenses. Every source,
change and license is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Pictures for the press are in [docs/media](docs/media/README.md), with a
[social preview](docs/media/social-preview.png) and the
[brand kit](docs/media/brand/README.md).
