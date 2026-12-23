# Township roadmap

Township v0.1 establishes the complete loop: scenario packages, fictional
residents with memory and relationships, deliberation over a day or a whole
campaign, a typed event stream, a living pixel frontend, live and recorded runs,
eight provider modes, and a deterministic zero-key path. The next chapters are
about making the engine more rigorous, more authorable, and more useful for
research without pretending that synthetic residents are a substitute for real
people.

This roadmap is directional, not a release promise. Milestones will be shaped in
[GitHub issues](https://github.com/StevenWang-CY/township/issues) before code lands.
The [Responsible Use policy](RESPONSIBLE_USE.md) is a design constraint for every
item below.

## Shipped in v0.1

- Generic scenario packages: elections and non-election civic choices use the
  same engine; no town, person, or option is hardcoded in backend logic.
- One-day round plans, and campaign calendars of several weeks that end in a vote,
  a count, and the morning after. A campaign has a spending cap and a checkpoint
  at the end of every day, and can be resumed. Towns run side by side, and residents travel
  between them.
- Conversations with a reason: people talk to whoever is standing near them, two to
  four at a time. Whatever moves somebody in a talk was said in front of them, and
  every change of mind cites what did it.
- Generated neighbors beside the written residents, so a town has a crowd. In a run
  the crowd never calls a model.
- One typed event contract across live WebSocket runs, persisted JSON artifacts,
  terminal replay, and the static browser replay player.
- Bedrock, Anthropic, the `claude` CLI, OpenAI, OpenRouter, Ollama, LM Studio, and
  deterministic mock providers behind a narrow, metered interface.
- Pixel town maps and residents painted in code, synthesized sound, pair personas,
  chat, trust, a journal, the Ledger, What if presets, accessibility settings, and a
  player that cuts a recording into a story for each town.
- Automated product-media capture from the recordings, plus an in-town debug overlay for
  simulation time, activity, wire events, connection state, and frame timing.
- `township` CLI scaffolds scenarios and residents, runs simulations headlessly,
  and replays saved work; offline tests validate scenarios, personas, providers,
  and the backend/frontend wire contract.
- Two end-to-end examples, fictional `millbrook-budget` and retrospective
  `nj11-2026`, each with a campaign recorded on a real model, and for NJ-11 an error
  analysis of a one-day run against the certified result.

## v0.2 — Reproducible experiment workbench

The first priority is turning a compelling run into a defensible set of runs.

- **Experiment manifests.** Record provider, resolved model, model parameters,
  scenario content hash, seed, concurrency, code version, and run parentage in
  every artifact.
- **Batch and repeated-run CLI.** Run the same scenario across seeds or providers,
  cap what the batch may spend, resume it when it is interrupted, and export one tidy
  dataset.
- **Run comparison.** Diff stance trajectories, issue salience, conversation
  networks, errors, token usage, and cost—not only final character states.
- **Evaluation harness.** Measure test-retest stability, persona sensitivity,
  consensus drift, option-order effects, and intervention sensitivity with
  documented metrics and confidence intervals over runs.
- **Schema versioning.** Event logs carry a version. Give scenario packages one too,
  publish migrations, and keep old recordings loadable as the wire evolves.
- **Provenance in the UI.** The disclaimer is on every page. Put scenario sources,
  persona authorship, and model/run metadata one click away from every chart.
- **Deterministic fault injection.** Reproduce provider timeouts, malformed tool
  calls, partial-town failure, and reconnect behavior for reliability testing.

## v0.3 — Deeper social dynamics

- **Conversation topology controls.** Who meets whom is weighed the same way in every
  scenario. Let authors choose homophily, bridge ties, geography, schedule overlap,
  and deliberate cross-group encounters.
- **Social role.** History, trust, and quarrels decide who meets and what lands. Add
  role, and what people keep to themselves, and show the network that results.
- **Memory experiments.** Compare bounded recency, authored durable memories, and
  optional retrieval-backed memory under the same evaluation harness before
  adding infrastructure by default.
- **Richer civic spaces.** A talk is two to four people. Support public meetings, with
  turn-taking and facilitation rules authored by the scenario.
- **Counterfactual controls.** Compare a news beat or intervention against a
  matched no-intervention branch while keeping the limitations explicit.
- **Following a claim.** People repeat at home what they heard in the next town.
  Show how a claim travels, and keep its whole chain of sources.

## v0.4 — Creator ecosystem

- **Scenario doctor.** `township scenarios` counts the reasons on each side and the
  push of the headlines. Extend it to sources, relationship symmetry, landmark
  references, recordings, licenses, and responsible-use metadata, and have it say how
  to fix what it finds.
- **Guided authoring.** Local preview and form-based editing for people who can
  write a nuanced resident but do not want to edit YAML by hand.
- **Portable scenario bundles.** Install, export, sign, and verify scenario
  packages independently of the application repository.
- **Community gallery.** Curated fictional and retrospective scenarios with clear
  provenance, content warnings, maintainer review, and version compatibility.
- **Extension points.** Document stable hooks for custom providers, phases,
  visualizations, and evaluators without requiring a fork of core modules.
- **Localization.** Translate chrome and scenario metadata while preserving
  authored multilingual resident voices and avoiding automatic cultural flattening.

## Living-world and product quality

These improvements can land continuously rather than waiting for a numbered
research release.

- Expand gesture and activity animation while keeping `prefers-reduced-motion`
  behavior first-class.
- Give everything that can be heard a visual equivalent.
- Refine touch navigation, virtual controls, focus order, screen-reader event
  narration, high-contrast charts, and keyboard access to the Phaser world.
- Keep the game engine out of the pages that do not need it, and maintain
  performance budgets for JavaScript, art, and recordings.

## Deployment and operations

Township defaults to a single-process, file-backed deployment because that keeps
the local and classroom path understandable. Larger installations may need:

- queued runs with cancellation, per-run concurrency and spend limits, and clear
  multi-user isolation;
- object storage or a database adapter for run artifacts and journals;
- authentication, rate limiting, abuse controls, and quotas before exposing live
  inference or voice endpoints to the public internet;
- privacy-preserving operational metrics that are opt-in, documented, and absent
  from the zero-key/offline path;
- deployment recipes for common self-hosted platforms and verified backup/restore.

## Explicit non-goals

Some ideas in the prototype-era plans do not belong on Township's path:

- **No live-election prediction feed.** Real-election scenarios remain
  retrospective, after results are certified; Township will not become an
  election-night forecast or influence tool.
- **No microtargeting optimizer.** Interventions exist to study model behavior,
  not to tune messages against real demographic groups.
- **No synthetic electorate claims.** More residents do not turn fictional
  composites into a representative sample.
- **No private-person replicas.** Residents remain fictional composites, never
  identifiable private individuals.
- **No hidden model magic.** A polished world cannot outrank source visibility,
  run metadata, uncertainty, limitations, and reproducibility.

## Help shape the next release

The most valuable contributions are not necessarily the largest. A sharp
evaluation metric, an accessibility fix, a locally grounded fictional scenario,
or one resident who carries a genuine contradiction can change the project more
than another provider adapter.

Open a [feature proposal](https://github.com/StevenWang-CY/township/issues/new?template=feature_request.yml),
read [CONTRIBUTING.md](CONTRIBUTING.md), and attach evidence or a small prototype
where possible. Roadmap items become milestones only after their scope, risks,
and acceptance criteria are clear.
