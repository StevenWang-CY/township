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

## What there is to do

<table>
  <tr>
    <td width="50%"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/details/change-of-mind.png" width="100%" alt="Carlos went from undecided to Mejia, and the page gives his two reasons. After talking with Esperanza: $2,800 was more than she had to live on in a month, and it was what he would have to pay. After talking with Keisha: she was a home health aide watching the same number, so it was not only him."></a></td>
    <td width="50%"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/details/resident.png" width="100%" alt="Carlos Restrepo at dusk, in his apron. He owns La Finca Restaurant. He is thinking that Tom comes in like clockwork, and that he is the kind of customer you build a place for."></a></td>
  </tr>
  <tr>
    <td valign="top"><strong>Hear what changed a mind</strong><br>A recording plays as a story, scene by scene. When a mind changes, the page says what brought it about, and you can go back and listen.</td>
    <td valign="top"><strong>Get to know somebody</strong><br>Everybody has a page: who they are, how they got to where they stand, who they listen to, and what they have said.</td>
  </tr>
  <tr>
    <td width="50%"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/details/map.png" width="100%" alt="A corner of the map: Montclair, with its bookshop and its amphitheater under a cherry tree, a river, wooded hills, and the railway curving in from Parsippany."></a></td>
    <td width="50%"><a href="https://stevenwang-cy.github.io/township/"><img src="docs/media/details/ledger.png" width="100%" alt="Eighty-four threads, blue for Mejia, orange for Hathaway and dotted for undecided, run from day to day. Where one crosses over stands the face of whoever changed their mind."></a></td>
  </tr>
  <tr>
    <td valign="top"><strong>Go to another town</strong><br>Take the road or the train. The same days went by there, with other people in them.</td>
    <td valign="top"><strong>Read the ledger</strong><br>One thread for each resident, from the first morning to the count. Follow one person and the whole page follows them.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/media/details/talking.png" width="100%" alt="A visitor asks Maria Santos what worries her most about losing help with health insurance. She answers: With the insurance help I’ve got left I pay a hundred eighty a month. Without it my kids don’t see a pediatrician. That’s the whole speech."></td>
    <td width="50%"><img src="docs/media/details/what-if.png" width="100%" alt="All 84 residents stand in a crowd, sorted by how they took the news: 70 anxious, four confused, ten indifferent. The ring under each shows where they stood."></td>
  </tr>
  <tr>
    <td valign="top"><strong>Move in and talk to them</strong><br>They answer in their own voice, remember you, and warm to you, or don’t.</td>
    <td valign="top"><strong>Ask “what if”</strong><br>Put a headline in front of everybody and hear what each of them makes of it.</td>
  </tr>
</table>

The first four are in the [hosted demo](https://stevenwang-cy.github.io/township/),
which plays recorded runs and calls no model. For the last two you need a server
of your own, and on that you can also start a campaign: set its pace, skip a day,
stop, and go on with it later. It all works with a mouse, a keyboard or a thumb,
and with reduced motion, high contrast and larger text.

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

The Python wheel is the engine and the CLI without the web app. For everything,
use this checkout or the Docker image.

## How it works

```mermaid
flowchart LR
    P["Scenario package<br/>JSON + Markdown"] --> O["Engine<br/>towns run in parallel"]
    L["Language model<br/>or deterministic mock"] <--> O
    O --> E["Typed event stream"]
    R[("Portable run<br/>saved, and played again")] <--> E
    E --> W["React + Phaser<br/>town, map, ledger"]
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

<a href="https://stevenwang-cy.github.io/township/?scenario=millbrook-budget"><img src="docs/media/details/millbrook.png" width="100%" alt="Millbrook Village in autumn, from above: a river with canoes, a boathouse, a white town hall, the ruin of a brick mill, and people talking by the bridge."></a>

This is Millbrook, which ships beside New Jersey: another folder on the same
engine, with two made-up towns deciding what to do with twelve million dollars.
Yours starts like this:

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
    <td align="center" valign="bottom"><img src="docs/media/residents/carlos-restrepo.png" alt="Carlos Restrepo" width="72"><br><sub>Carlos<br>Restrepo</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/maria-santos.png" alt="Maria Santos" width="72"><br><sub>Maria<br>Santos</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/miguel-hernandez.png" alt="Miguel Hernandez" width="72"><br><sub>Miguel<br>Hernandez</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/rosa-chen.png" alt="Rosa Chen" width="72"><br><sub>Rosa<br>Chen</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/jordan-williams.png" alt="Jordan Williams" width="72"><br><sub>Jordan<br>Williams</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/vikram-iyer.png" alt="Vikram Iyer" width="72"><br><sub>Vikram<br>Iyer</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/jen-russo.png" alt="Jen Russo" width="72"><br><sub>Jen<br>Russo</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/mike-brennan.png" alt="Mike Brennan" width="72"><br><sub>Mike<br>Brennan</sub></td>
    <td align="center" valign="bottom"><img src="docs/media/residents/frank-deluca.png" alt="Frank DeLuca" width="72"><br><sub>Frank<br>DeLuca</sub></td>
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

| Scenario | Who lives there | The question |
|---|---|---|
| **The Millbrook Surplus** | 38 people in 2 towns | How to spend a one-time surplus of twelve million dollars. Fictional from end to end. |
| **The NJ-11 Special Election** | 84 people in 4 towns | Who should represent New Jersey’s 11th Congressional District. A retrospective of the certified race of April 2026, with its real candidates. |

Eight people in Millbrook and 26 in NJ-11 are written by hand and speak through a
model. The others are generated neighbors, committed as scenario data
(`agents/<town>/_neighbors.json`, made from `community.json` by
`township new-neighbors`).

### What the shipped recordings are

| | NJ-11, the campaign | NJ-11, one day | Millbrook, the campaign |
|---|---|---|---|
| Days | 21, and the morning after | 1 | 10, and the morning after |
| Played by | Claude Sonnet, through the Claude Code CLI | Claude Sonnet, on Bedrock | Claude Sonnet, through the Claude Code CLI |
| Events | 10,868 | 883 | 1,770 |
| Conversations | 1,036 | 74 | 133 |
| Model calls | 3,367 | 405 | 447 |
| Tokens | 58,369,460 | 1,501,405 | 8,025,566 |
| Cost at API prices | $216.64 | $7.33 | $31.04 |
| In the end | 64 of 84 voted: 46 for Mejia, 17 for Hathaway, 1 for Bond | Of 26, 19 leaned to Mejia, 5 to Hathaway, and 2 were undecided | 26 of 38 voted: 17 for roads and the bridge, 5 for the greenway, 4 for paying down debt |

The two campaigns cost nothing beyond a Claude subscription. On the morning of
day 13 of NJ-11 a transient error cost three to six residents in each town their
turn in two beats, and the engine carried them forward. Millbrook also has a day
played by the mock.

**This is what characters did. It is not a vote, a sample or a forecast.** The
[NJ-11 retrospective](docs/nj11-retrospective.md) sets the one-day run beside the
certified result and documents selection bias, drift toward consensus, blindness
to turnout, and where the simulation was wrong. Every event log is
[committed with its scenario](scenarios/), so the claims can be checked.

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
