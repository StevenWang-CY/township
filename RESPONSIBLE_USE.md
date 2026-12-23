# Responsible Use

## Why this document

Township simulates political deliberation with AI agents, and its flagship
scenario revisits a real election. AI-generated election content can mislead
people even when nobody intends it to: a simulated town that "votes" looks a
lot like a poll, and a synthetic resident with a name, a job, and worries
looks a lot like a person. We built Township because agent simulation is a
genuinely useful lens on how communities deliberate — and we would rather
over-explain what it is than let anyone mistake it for something it isn't.

One honest caveat up front: Township is MIT-licensed, and the MIT license
imposes no use restrictions. This document is not a license amendment. It is
the project's public statement of which uses we endorse, which we condemn, and
which design choices we hold ourselves to.

## What Township is — and is not

Township is a **deliberation simulator**: a research and education tool for
watching how opinions form, spread, and shift when AI agents with distinct
backgrounds, incomes, and worries talk to each other about a shared civic
question.

Township is **not**:

- **Not a poll.** Nothing it produces measures what real voters think.
- **Not a forecast.** Simulated residents reaching a conclusion says nothing
  about what a real electorate will do.
- **Not a persuasion tool.** It exists to make deliberation visible, not to
  discover what message moves which demographic.

## The disclaimer

Every scenario supplies this four-part disclosure contract. The core notice is
fixed; the resident, subject, and output notices must describe that package
accurately. Township keeps the active package's notices visible in the UI and
embeds them in persisted summaries and exported outputs. The baseline below is
quoted in general project documents; individual packages use more precise copy.

> **Township is a simulation, not a poll.** Its outputs do not measure real public opinion and must never be presented as if they do.
> **The residents are fictional composites**, informed by public demographic data. No real resident is depicted.
>
> That includes the **neighbors tier**: the 12–18 background residents per town in `agents/<town>/_neighbors.json` are generated composites (names drawn from generic pools, occupations and leanings from authored per-town mixes), committed as scenario data and run by the deterministic influence ledger. During a run no neighbor is ever put to a language model; what they say comes from the scenario's own argument lines and a short book of everyday phrases. Their generated prompts say they are not real people, and nothing they say or decide describes anyone who exists.
>
> A campaign run — three weeks of beats, a debate night, an election day with ballots and a count — is still a simulation of fictional residents. Its tallies, turnout and "winner" describe those characters and the model that voices them, never an electorate; treat a recorded campaign as a story about how opinions can move, not as evidence of how they did or will.
> **Real public figures are represented through public source material**, summarized where necessary; verify the scenario's cited sources before relying on any claim.
> **Every output is an LLM artifact**, shaped by who wrote the personas and by the model's own biases.

## Intended uses

- **Education and civics classrooms** — watching a town argue about a budget
  is a better civics lesson than a diagram of one.
- **Deliberation and opinion-dynamics research** — a reproducible sandbox for
  studying how framing, network structure, and news events shift agent
  opinions.
- **Media-literacy demonstrations** — showing an audience how convincing
  synthetic "public opinion" looks is one of the best inoculations against it.
- **Journalism prototyping** — exploring how a story or policy question might
  land across different communities, before (never instead of) real reporting.
- **Game and agent development** — a working, documented multi-agent town to
  build on.

## Prohibited uses

We will publicly and unambiguously condemn any use of Township for:

- **Voter microtargeting or persuasion-campaign optimization** — using
  simulated residents to tune messaging aimed at real voters.
- **Astroturfing or sockpuppet content generation** — publishing agent output
  as if it came from real people, anywhere, in any volume.
- **Presenting outputs as real polling or predictions** — in journalism,
  campaign material, social media, or anywhere else.
- **Impersonating real private individuals** — building a persona around an
  identifiable non-public person, with or without their name attached.
- **Election-eve influence operations** — deploying simulated content about a
  live election timed to when real people are voting.
- **Harassment** — personas or outputs that target, demean, or caricature any
  real person or community.

## Design commitments

These are decisions built into the project, not aspirations:

1. **Residents are always fictional.** Every persona is a composite informed
   by public demographic data. Contributions depicting real private
   individuals are rejected in review, full stop.
2. **Real people appear only as sourced public figures.** Candidates and
   officials enter a scenario through public source material — summarized
   where necessary, with a source list that readers should independently
   verify — never as fictional residents or fabricated constituent voices.
   The flagship package primarily contains authored summaries and file-level
   source lists; it is not a transcript or a claim-level quotation archive.
3. **Disclaimers ship in the product.** The fixed core notice and the active
   package's resident, subject, and output notices appear in the UI and
   accompany simulation outputs. They are not buried in a README.
4. **The flagship real-election scenario is retrospective.** The NJ-11 special
   election scenario was published only after the April 2026 results were
   certified, alongside an honest error analysis of where the simulation
   diverged from reality. We simulate real elections to study deliberation
   after the fact — not to influence one in progress.
5. **What residents argue is written down and can be checked.** The reasons
   people give each other are scenario data: each says what it claims, and for
   real candidates claims only what the package's sources say. Every option
   gets about as many reasons for it as against it, no side is left unable to
   answer another, and `township scenarios` prints the count, along with
   which way a package's headlines push.
6. **Nobody votes whose own story says they cannot.** A resident without a
   vote talks, worries and changes their mind like anyone. No ballot is cast
   for them and no count includes them. The record says what they would have
   chosen, and says that that is what it is.
7. **No number is fitted to an electorate.** How much an argument moves
   somebody, how often people meet, how long a doubt lasts: these are design
   choices, each with its reason in `backend/simulation/constants.py`, held to
   ranges that make a town worth watching. Tuning them until a run matches a
   real result would turn a story about deliberation into an implied
   forecast. We don't, and we ask you not to.
8. **A recording is read before it is published.** Residents are played by a
   language model, and a model will hand a real candidate a vote they never
   cast or a sentence they never said. We learned that late: the two NJ-11
   recordings had been public for months when, in December 2026, every line of
   them was read against the public record. Whatever states such a thing as
   fact is now left out, and out of older versions in this repository as well.
   Nothing is reworded: the gap is marked "[…]" and the page says why. About
   one spoken line in seven of the campaign carries that mark.
   What is left is the opinion of invented people. Some of it is unfair to
   real ones, and none of it is evidence of anything.
   [`scripts/withhold.py`](scripts/withhold.py) does the leaving out, and the
   [scenario format](docs/scenario-format.md#before-you-publish-a-recording)
   asks the same of every package about real people.

## Known limitations

Take every output with all of the following in mind:

- **Demographic bias.** LLMs are trained on WEIRD-skewed data and render some
  communities in far higher fidelity than others. A simulated Dover
  restaurant owner is a model's idea of one.
- **Sycophancy.** LLM agents agree too easily; simulated deliberation drifts
  toward consensus faster than real rooms do. So here the engine, not the
  model, decides what persuades whom, and a model may state only a stance the
  resident's own reasons have brought within reach. That limits the drift. It
  does not make the outcome true.
- **An invented psychology.** The rules by which a mind changes here lean on
  published findings for their direction, never for their size. They describe
  characters in a story, not how anyone's neighbors think.
- **Author bias.** Personas encode their authors' assumptions. Ours are
  written with care, and they are still one team's portrait of four towns.
- **Small N.** Twenty-six written residents and a few dozen generated
  neighbors are a stage-play cast, not a sample. No statistic derived from
  them means anything about a population.
- **Synthetic turnout.** Authored turnout probabilities and a simple confidence-based
  heuristic determine fictional ballots. This is not a validated model of real-world
  turnout; simulated tallies are not electorate vote shares.
- **Prompt sensitivity.** Small changes in persona or scenario wording can
  shift outcomes. Treat any single run as one telling of a story.

## Reporting misuse

If you see Township used in ways this document prohibits — a fake poll, an
astroturfing operation, a persona of a real private person — we want to know.
Report privately via [GitHub security advisories](https://github.com/StevenWang-CY/township/security/advisories/new)
for anything sensitive, or open a [GitHub issue](https://github.com/StevenWang-CY/township/issues)
for anything public. We will respond, and where warranted, respond publicly.
