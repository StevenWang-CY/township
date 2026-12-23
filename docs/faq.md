# FAQ

### Is this a poll?

No. This is the one answer that matters most, so here is the disclaimer that ships
with Township, quoted from [RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md). The core
notice is fixed; each package supplies more precise resident, subject, and output
lines that remain visible in the UI and travel with its exported runs:

> **Township is a simulation, not a poll.** Its outputs do not measure real public opinion and must never be presented as if they do.
> **The residents are fictional composites**, informed by public demographic data. No real resident is depicted.
> **Real public figures are represented through public source material**, summarized where necessary; verify the scenario's cited sources before relying on any claim.
> **Every output is an LLM artifact**, shaped by who wrote the personas and by the model's own biases.

If you fork or deploy Township, keep it visible. Read the rest of
[RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md) for intended uses, prohibited uses, and
the project's design commitments.

### How much does a simulation cost?

It depends on cast size, round plan, provider, model, output length, retries, and
whether the provider accepts a prompt-cache read. Treat a pre-run estimate as a
budget ceiling, not a quote.

The repository holds a few concrete reference points. The one-day NJ-11 recording,
which the retrospective is about, took 26 fictional residents through five rounds
and produced 883 events without a failure. The committed cache reports:

| Meter | Recorded value |
|---|---:|
| Model calls | 405 |
| Metered token units | 1,501,405 |
| Cache reads / writes | 0 / 1,016,470 tokens |
| Cost when the district summary finalized | $7.3192 |
| Final provider usage, after the narrative recap call | **$7.3298** |

That is the cost of one specific July 21, 2026 Bedrock/Claude run, not a promise
about what another model or provider will charge. The exact artifact is
[`scenarios/nj11-2026/demo/simulation_cache.json`](../scenarios/nj11-2026/demo/simulation_cache.json),
and its interpretation and limitations are documented in the
[NJ-11 retrospective](nj11-retrospective.md).

That run is also why whole-system-block prompt caching is **off by default**. The
system prompt carries changing memories, stance, and goals; this artifact paid
for cache writes and received no cache reads. `BEDROCK_CACHE_SYSTEM=1` or
`ANTHROPIC_CACHE_SYSTEM=1` is an experimental opt-in for workloads that prove a
different pattern. `GET /api/simulation/status` reports cache reads, writes, tokens,
and dollars, while `township run` prints final usage. Use the mock, replay, or a
local model while iterating, then run a single town or fewer rounds before paying
for a full scenario.

A campaign is a different size of thing. NJ-11's quick plan makes about 300 model
calls today and its 22-day campaign about 2,000, and `township run` plays the
campaign unless you say `--preset quick`. Before it starts a paid campaign it prints
an estimate and asks; with `--budget 5` it stops cleanly before it would pass five
dollars. The two campaign recordings in the repository were made through a Claude
subscription, which bills nothing per call. At API rates the `claude` CLI put them at
$216.64 for NJ-11 (3,367 calls, on an earlier engine that asked the model more) and
$31.04 for Millbrook (447 calls).

### Can I run it completely free?

Yes, three ways:

1. **Mock provider** — `township run --provider mock` runs the whole pipeline on a
   deterministic zero-key mock. `LLM_PROVIDER=mock make dev` does the same through
   the visual app. The engine decides who meets, what they argue and who is moved,
   exactly as it does with a model; the words are the ones the scenario's authors
   wrote for each resident and each argument. Every event and chart is real, and a
   resident you walk up to answers your question from what is in their file. All
   backend tests run this way.
2. **A recording** — **Watch it again** on the Ledger, or
   `POST /api/simulation/replay`, plays a finished run back through the same pages
   with no model calls. `township replay --run-id ...` prints one in the terminal.
3. **Local models** — `LLM_PROVIDER=ollama` (default model `llama3.1`, base URL
   `http://localhost:11434/v1`) or `LLM_PROVIDER=lmstudio` run against your own
   hardware. Township reports $0.00 in API charges for these providers; that does
   not account for hardware, electricity, or hosted local-model infrastructure.

### Does it need AWS?

No. Bedrock is one of eight providers. `LLM_PROVIDER` accepts `bedrock`,
`anthropic`, `claude-cli`, `openai`, `openrouter`, `ollama`, `lmstudio`, and `mock`;
left unset, the factory auto-detects from whichever API key is present
(`ANTHROPIC_API_KEY`, `AWS_BEARER_TOKEN_BEDROCK`, `OPENAI_API_KEY`,
`OPENROUTER_API_KEY`), then from an installed `claude` CLI, and falls back to the
mock. See the provider matrix in [deployment.md](deployment.md).

### What happens if I have no API keys at all?

It runs. If the `claude` CLI is installed and signed in, Township uses your Claude
subscription through it, and says so in the log; set `LLM_PROVIDER=mock` or
`TOWNSHIP_NO_CLI_AUTODETECT=1` if you would rather it did not. Otherwise the provider
factory falls back to the deterministic mock — loudly, with a log warning telling you
exactly which env vars would change that. A fresh clone goes end to end with zero
credentials; this is a deliberate invariant, enforced nightly by CI
(`.github/workflows/smoke.yml`).

### What models work?

Anything your chosen provider serves through the adapter's API shape. The cost
catalog knows selected Claude and OpenAI model families. Unknown OpenAI-compatible
and local models report $0.00; unknown Anthropic-family ids use Township's Sonnet
catalog rate as an estimate. Neither result is a provider quote. Verify current
provider pricing before a paid run. Each
provider has a model env override (`BEDROCK_MODEL_ID`, `ANTHROPIC_MODEL`, `OPENAI_MODEL`,
`OPENROUTER_MODEL`, `OLLAMA_MODEL`, `LMSTUDIO_MODEL`). A persona may optionally pin
its own model with a `model:` key in frontmatter, but shipped personas leave that
unset so provider configuration behaves predictably. A custom scenario can still
run one town on Haiku and another on Sonnet by pinning selected residents.

The source development install and Docker image include the optional OpenAI client.
If you installed only the Python wheel, run `pip install 'township[openai]'` before
selecting OpenAI, OpenRouter, Ollama, or LM Studio.

### How long does a simulation take?

On the mock provider: seconds. NJ-11's quick plan (84 residents, four towns, five
rounds) takes a second or two, and its whole 22-day campaign about ten. With a real
provider it is the model calls that take the time, about 300 and 2,000 of them. A run
makes them for the written voices only; the generated neighbors never need one. At
most ten calls are in flight at once, or four through the `claude` CLI, and
`LLM_MAX_CONCURRENT` changes that. With a hosted Claude model expect minutes to tens
of minutes for the quick plan, and hours for a campaign.

Watching a run live is slower on purpose: at 1× a beat lasts long enough to hear its
longest conversation through. You can pause it, speed it up, or skip to the next
day. To show somebody Township, play a recording instead. It starts at once and
costs nothing.

### Do residents remember talking to me?

Yes, privately. The *relationship* — a trust score from −100 to 100, encounter count,
topics discussed, and the bounded profile details you supplied — persists to
`data/state/relationships.json` and changes how the resident treats your next
authorized chat, from terse and guarded to warm and personal. While you are talking
they also have what was just said in front of them: the page sends the last few lines
along with each message, and the server keeps no transcript of its own. The journal
(`/api/journal`) keeps the transcript you choose to save. Both stores require a random
browser-held capability; only its SHA-256 digest reaches disk.

The digest binding is durable before the first private record is written, and each
private mutation reaches disk before its endpoint returns success. Corrupt capability,
relationship, or journal state locks these routes closed instead of exposing an empty
store. On upgrade, rows created before capabilities existed cannot be securely
assigned to a browser: Township removes them from the active files and keeps a local,
API-inaccessible `*.legacy-unbound.json` quarantine for operator review.

Private chat text is deliberately not added to what a resident remembers in the
simulation, persisted in run artifacts, broadcast over WebSocket, or used to change
the shared simulation opinion. `opinion_changed` comes only from the run itself and
from what somebody puts to the town on the What if page, which everyone watching can
see. This avoids letting one viewer silently alter every other viewer's world.

### How accurate was the NJ-11 simulation?

The flagship scenario revisits New Jersey's April 2026 special election — and it was
published only after the results were certified, as a retrospective, per the
project's responsible-use commitments. The interesting part isn't a single
headline number but *where* the simulated deliberation tracked reality and where it
diverged — which towns it read well, which dynamics (sycophancy, consensus drift,
turnout blindness) pulled it off course, and what that says about LLM agents as a
lens on deliberation. The full written error analysis against the certified
results is [nj11-retrospective.md](nj11-retrospective.md) — a town-by-town
side-by-side of the one-day recording and the official numbers.

### Why are personas Markdown files?

Because a persona is prose, and prose belongs in a text file, not a database. Each
resident is one `.md` file — YAML frontmatter for structured facts (age, occupation,
registration, initial lean, concerns, daily routine, relationships), Markdown body
for the voice: history, worries, and what would change their mind. That makes
personas git-trackable and diffable, editable without touching code, reviewable by
non-programmers, and honest — you can read exactly who the author decided this
person is. The richer the file, the better the deliberation.

### How do I add a town or a whole new scenario?

All deliberation content lives in a scenario package under `scenarios/<id>/` —
towns, personas, options, news beats, What if presets. A town with no map of its own
is drawn from its landmarks, so a new package can be watched on its first day.
Scaffold one:

```bash
township new-scenario my-town-vote      # loadable package with 1 town, 2 residents
township new-agent my-town-vote townsville --name "Jane Doe"
township run --scenario my-town-vote --provider mock   # smoke it, free
SCENARIO=my-town-vote make dev                          # watch it in the app
```

Adding a town to an existing scenario is a `towns/<id>.json` file (landmarks,
demographics, accent color), a directory of personas under `agents/<town>/`, and the
town id in `scenario.json`'s `town_order`. The full format — round plans, news
beats, option files, context extras — is specified in
[scenario-format.md](scenario-format.md).

To give a town a map, run the builder:

```bash
python3 -m scripts.mapgen.build_maps --scenario <scenario> --town <town> --preview
```

Then declare the exact scenario-qualified paths
`assets/maps/<scenario>/<town>.tmj` and
`assets/maps/<scenario>/<town>-preview.png` in the town's `map` block. `make maps`
makes the rest: the pictures the scene loads, the postcards and the map of the
district. Hand-tuned Python layouts use underscore-normalized ids under
`scripts/mapgen/layouts/<scenario_with_underscores>/<town_with_underscores>.py`; see the
[map-generation guide](../scripts/mapgen/README.md).

### Do I have to simulate elections?

No. The engine deliberates any civic question. The repo ships `millbrook-budget` — a
fictional two-town vote on a budget question — precisely to prove nothing about
elections is hardcoded. `scenario.json`'s `kind` field distinguishes `election` from
`vote`, and the options can be candidates, budget lines, or anything a town could
argue about.

### Can I save and share a run?

Persistence is best-effort so a storage failure cannot retroactively fail a completed
deliberation. On success, one complete `runs/<run_id>/` appears atomically with a
summary and full public event log; the narrative recap is optional.
`GET /api/runs/{run_id}/export` downloads a self-contained JSON bundle, and the receiving
side can replay it with `POST /api/simulation/replay` — the full pixel-town playback,
no LLM calls.

Current artifacts carry explicit schema and privacy versions. Township hides/refuses
unversioned runs and caches because old player chat can be embedded in ordinary-looking
public prose that event-type filtering cannot identify. Regenerate old artifacts;
never make them shareable by adding version fields manually. When a recap exists,
`GET /api/simulation/recap` returns its Markdown story and headline.

### Can I run just one town?

Yes — cheaper and faster for iteration. `TOWN=dover make sim`,
`township run --town dover --rounds 3`, or `POST /api/simulation/start` with
`{"town": "dover", "rounds": 3}`.

### What's the license, and whose art is this?

Township's code and original art are MIT-licensed (see [LICENSE](../LICENSE)). That
includes every resident, portrait and passer-by, the streets and the buildings, all
painted in code, and every sound, which is synthesized. The lawns come from an RPG
tilesheet by way of AI Town: hilau, George Bailey, bluecarrot16, and earlier LPC
contributors, under CC BY-SA 3.0. The typefaces, Newsreader and Inter, are under the
SIL Open Font License. [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) lists
every file that came from somebody else, with its source links, attribution chain,
modification notices, and known provenance qualifications.

### I saw Township being misused. Where do I report it?

If you see a Township output presented as a real poll, an astroturfing operation, or
a persona of a real private person — the project wants to know. Report privately via
[GitHub security advisories](https://github.com/StevenWang-CY/township/security/advisories/new)
for anything sensitive, or open a
[GitHub issue](https://github.com/StevenWang-CY/township/issues) for anything
public. [RESPONSIBLE_USE.md](../RESPONSIBLE_USE.md) spells out what counts as
misuse; the project commits to responding, publicly where warranted.
