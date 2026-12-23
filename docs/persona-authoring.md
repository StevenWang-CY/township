# Writing a resident — the persona authoring guide

Every resident in Township is one Markdown file: YAML frontmatter that the engine
reads as data, and a markdown body that becomes the resident's system prompt, verbatim.
No code, no registration step. Drop a file into a scenario's `agents/` tree and the
town has a new voice.

This guide covers the anatomy (what every field does and how the engine uses it),
the craft (what separates a resident people quote from a demographic with a name),
the ethics rules, and the submission checklist. A complete annotated example lives
in [`persona-template.md`](persona-template.md) — it passes the lint if you drop it
into `scenarios/millbrook-budget/agents/harlow-crossing/`.

## Quick start

```bash
# Scaffold a skeleton with valid frontmatter for the scenario's stances
township new-agent millbrook-budget harlow-crossing --name "Priya Nair"

# ...write the persona (this guide), then check your work:
python3 -m pytest tests/test_persona_lint.py -q

# Watch them live, no API keys needed:
township serve --scenario millbrook-budget --provider mock   # then, in another shell:
make sim

# Or headless, straight to a recap:
township run --scenario millbrook-budget --provider mock
```

## Anatomy of a persona

Files live at `scenarios/<scenario-id>/agents/<town-id>/<role-slug>.md` — the
filename is a descriptive role slug by convention (`colombian-restaurant-owner.md`,
`night-shift-nurse.md`); who they are comes from the `name` field.
The loader (`backend/core/agent_loader.py`) parses each file into an
`AgentDefinition` (`backend/core/persona.py`) and derives the resident's id from the
name: lowercase, spaces to hyphens, dots stripped — `"Carlos Restrepo"` becomes
`carlos-restrepo`. Other files refer to your resident by that slug or by
the display name.

### Frontmatter reference

Required fields. The load fails if one is missing, and on any field it does not know:

| Field | Type | What it does |
|---|---|---|
| `name` | string | Display name. The id is derived from it (see above). |
| `town` | string | Must match both the directory the file sits in and a `towns/<town-id>.json` manifest. The load fails otherwise. |
| `description` | string | One line about them, for whoever reads the package or the roster (`GET /api/simulation/agents`). Lead with the tension, not the résumé. |
| `age` | int | Told to the model when a visitor talks with them. |
| `occupation` | string | Shown with their name, and told to the model of whoever they talk with. |
| `household` | string | Who depends on them. Ground it in specifics — names, ages, jobs. Told to the model when a visitor talks with them. |
| `income_bracket` | string | e.g. `~$85k household`. Money is where civic questions get personal. Only people read this field, so say in the body what the number means. |
| `language` | string | e.g. `Spanish primary, functional English`. Pair it with voice instructions in the body. |
| `political_registration` | string | Free-form — each scenario defines its own registrations. |
| `initial_lean` | string | Must be one of the scenario's stance ids: its `options[].id` values plus `undecided` (from `scenario.json`). The load fails on anything else. |
| `top_concerns` | list of strings | Three to five, concrete and personal, the heaviest first. The order becomes the resident's issue weights: which arguments they raise, which ones move them, and what other people bring up with them. What a conversation is about is always an argument from the scenario's `options/<id>.json`, so write concerns the arguments can touch. They are also listed on the resident's page. |

During a run the model is shown the body below the frontmatter, not the name, age,
work, home or concerns above. Whatever a resident has to know about their own life
goes into the body.

Optional fields with defaults:

| Field | Default | What it does |
|---|---|---|
| `tools` | `[Discuss, FormOpinion, ReactToNews]` | What they may be asked to do. The engine picks the tool for each moment itself, so leave this alone. |
| `model` | provider default | A model for this resident alone. Omit it to honor the active provider's environment configuration. |
| `can_vote` | `true` | `false` for somebody whose own story says they cannot vote. They talk, worry and change their mind like anyone. No ballot is ever cast or counted for them; the record notes what they would have chosen, and says that that is what it is. |
| `persuadability` | `0.35` when registered with a party, `0.6` when not | How far an argument moves them, from 0 (it does not) to 1. |
| `party_loyalty` | `0.5` when registered, `0.1` when not | How far the badge alone pulls them toward the option that shares it. |

Leave the last two out unless the story you wrote disagrees with the default.
Somebody voting for a party for the first time is registered with it and not loyal
to it, and without `party_loyalty: 0.1` the engine cannot know that. The remaining
traits (`media_diet`, `turnout`, `issue_weights`, `tier`) are in
[scenario-format.md](scenario-format.md#issues-alignment-and-news-effects-the-influence-model).

Five more are optional and default to empty. These are where a resident stops being
a survey respondent and starts being someone you can watch:

#### `goals` — an arc across the run, and errands

```yaml
goals:
  round_0: "Get the actual platform documents. Read them like an after-action review."
  round_1: "Talk to Tom Kowalski at the VFW post — what do Dover vets see I don't?"
```

Goals are taken in order, and each covers its own stretch of the run: one round of
a quick plan, four days of a three-week campaign. While it lasts it is in the
resident's prompt under `ON YOUR MIND` (`backend/simulation/threads.py`,
`stage_goal`). Written well, goals give a resident an arc — investigate, consult,
test, decide. Keys are `round_0`, `round_1` and so on, no more of them than the
scenario's `round_plan` has rounds. Aim the middle ones at the news the resident
will actually see, and the last at the vote.

**A goal that names somebody is also an errand.** "Talk to Tom Kowalski at the VFW
post" sends Frank to find Tom during that stretch, into the next town if that is
where Tom is, and the conversation that follows is captioned with why he came. Give
the errand an opening line and the argument he came to hear about under
`says.errands` (below). A persona that writes errand lines goes on exactly those
errands and no others.

#### `says` — their own words

```yaml
says:
  arguments:
    roads.eleven-minutes:
      - "I've stood in a kitchen after eleven minutes. There isn't a kitchen."
  moves:
    hold: ["Copy all. My position hasn't changed."]
    stuck: ["I don't have a number for that. I'll get one."]
  errands:
    round_3: { say: "You've got a pension case. Five minutes, and I'll hear all of it.", about: bonds.interest }
```

A written voice never speaks from a template. Under the mock it says these lines as
they stand, a real model is shown some of them as the way this person talks, and
where a voice has no line for a moment it nods. This is the field that decides
whether a resident is worth listening to. Three to five arguments make a person, and
a line for the other side's best point makes a better one.

Some moments come up in more than one place, and a line has to fit them all. `listen`
also answers small talk. `concede` also follows something hard, so it is no place for
a joke. `snap` has to fit after any argument, and `part` at any hour. `seek` tells a
friend what had them stuck, and `{short}` in it is filled with the very words that
were said to them: `"{other} hit me with “{short}” and I had no response."` All the
moments, the limits and the rules for a line are in
[scenario-format.md](scenario-format.md#in-their-own-words-says).

#### `routine` — where they are, hour by hour

```yaml
routine:
  - { time: "08:00", location: "La Finca Restaurant", activity: "Opens La Finca, preps stocks and arepa dough" }
```

The routine decides whom a resident can meet. Before every beat the engine puts
everybody where their routine has them at that hour (`backend/simulation/whereabouts.py`),
and **people talk to whoever is standing near them**: two residents who ought to meet
need a stop in common at a common hour. The scene walks them there and reads the
`activity` for what they do on arrival. `location` must name a landmark from the
town's `towns/<town-id>.json`; one that names nothing is passed over, and the lint
requires that at least 80% of a scenario's routine locations resolve. The slack is
deliberate: an off-map prose location (a hospital in the next city, a train to
campus) is fine texture, in moderation.

An activity that opens with a weekday ("Tuesdays: coffee with Gordon") only happens
that day. A location written `"<town-id>: <landmark>"` is a commute: on working days
they are in that town for that stop, and what they hear there they carry home. A
resident without a routine stays where they were put, which reads as exactly that.

#### `relationships` — the structured half of the web

```yaml
relationships:
  - { agent: "tom-kowalski", type: "friend", strength: 0.7, context: "Regular customer for 14 years — always pollo a la plancha, no rice, extra plantains, 20% tip" }
```

The `agent` target may be a slug (`tom-kowalski`) or a display name
(`Tom Kowalski`); both work. A target that is nobody in the scenario fails the load.
`type` is a word or two, shown on their page. `friend`, `old friend`, `neighbor`,
`colleague`, `customer`, `mentor`, `elder`, `sparring partner` and `family` also decide
how a talk between the two is introduced; any other word is fine and is introduced as
two people who know each other. Use `strength` roughly as: 0.3 acquaintance, 0.5
solid, 0.7+ close. The `context` string is where the texture lives — make it a fact,
not a category.

The engine starts from these entries: people turn to somebody they know before they
turn to a stranger, and believe them sooner, by `strength`. From then on ties grow
with every talk and strain when two people quarrel. The first six are also listed in
the resident's prompt under `PEOPLE YOU KNOW`, a line each. A line is not a history,
so narrate every relationship in the body too (see
[Relationship webs](#relationship-webs) below).

Nobody ever talks to someone in another town: they go. Friendships across a town line
are declared in `scenario.json` as `cross_town_pairs`, by display name. On Wednesday
and Saturday evenings of a campaign half of the pairs meet, and each pair takes turns
at who does the traveling. If your resident should have a friend across the river,
that's a scenario-file change to propose alongside the persona.

#### `idle_thoughts` — the ambient interior monologue

```yaml
idle_thoughts:
  - "Bridge posted at eight tons. Engine 2 weighs nineteen. Do the math the town keeps not doing."
```

Now and then, in a live town with nothing else going on, one resident on screen is
seen to think one of these; a resident without any borrows from a generic pool
(`frontend/src/game/town/Residents.ts`). They also stand on the resident's page, and
a persona without `says` lends them to its conversations. No LLM call is involved;
these are pure characterization, and they are the fastest way to hear whether a voice
works. Seven to twelve lines is the sweet spot.

### The body: the system prompt

Everything below the frontmatter's closing `---` is passed to the model verbatim
as the base of the resident's system prompt. Write it in second person — "You are
Carlos Restrepo, age 51." At simulation time the engine appends, in order: what the
scenario is about, their town and which town they are in today, the people they know,
their ten most recent memories, where they stand and how sure they are, the goal for
this stretch of the run, a few of their own lines, and a standing instruction to be
this person on an ordinary day, to be torn when they are torn, and to make up nothing
about whatever is on the ballot (`system_prompt` in `backend/simulation/prompts.py`).

The engine decides what a turn does: who raises which argument, whether there is an
answer, who gives way. The model finds the words, and it can only find them in what
you put in the body. The strong bodies in the shipped scenarios all cover, in roughly
this order: history and material stakes, voice mechanics, the honest case for their
lean, the honest case against it, and the social web plus media diet, closing on the
emotional register in a single line. Four to seven paragraphs. Study
`scenarios/nj11-2026/agents/dover/colombian-restaurant-owner.md` and
`scenarios/nj11-2026/agents/randolph/retired-veteran.md` — they are the house
exemplars, and the rest of this guide quotes them.

## The craft

### Voice: mechanics, not adjectives

"Speaks with a slight accent" gives the model nothing. Repeatable mechanics —
filler words, sentence length, code-switching triggers, forms of address, what
they *don't* say — give it everything. Carlos Restrepo:

> You are friendly and talkative with customers but guarded about politics —
> talking politics in a restaurant loses you customers. You switch between Spanish
> and English mid-sentence without noticing. You say "mira" and "bueno" as filler
> words, call everyone "hermano" or "mi amor." Your English is functional but you
> stumble on complex political vocabulary, which frustrates you because you
> understand more than you can express.

Every clause is an instruction the model can execute, and the last one is the best
kind: a *limitation* that produces behavior (reaching for words, frustration,
switching to Spanish). Frank DeLuca's voice is built the same way from opposite
parts:

> You speak with the economy of a career officer. You do not waste words.
> Sentences are short. Points are direct. You say "affirmative" instead of "yes"
> when you are being emphatic, and "negative" instead of "no" when you are being
> final. You call people "son" regardless of their age, which some find
> patronizing and others find comforting.

Notice the paragraph *demonstrates* the register it describes. Then hold your
voice against its nearest neighbor: Millbrook's Dana Whitcomb also speaks in
clipped professional shorthand, but hers is fire-radio brevity ("copy that,"
"that's the call") where Frank's is parade-ground formality. Two clipped voices,
zero confusion. The working test, straight from the PR checklist: put your
resident's idle thoughts next to their closest neighbor's — if you could swap the
names, keep writing.

### Genuine ambivalence beats flat advocacy

Residents change their minds here; one who is a walking press release produces
transcripts nobody reads. The most watchable residents are pulled
in two directions by facts from their own lives. Carlos again:

> You are deeply torn about this election. Mejia's promise to abolish ICE speaks
> to your gut — in 2023, ICE picked up a father of three from the laundromat on
> Dickerson Street and his wife did not know where he was for eleven days. That
> haunts you. But Hathaway's tax talk hits you every time you write a check to
> Morris County.

Both pulls are concrete, local, and his. Even *decided* residents need friction —
it's what makes their certainty legible instead of cartoonish. Frank supports
Hathaway "clearly and without reservation," and still:

> Not because you agree with him on everything — his Yale pedigree and his Chris
> Christie background are not your world —

and, from his idle thoughts: *"Christian nationalist undercurrent worries me. I
will not say it aloud at Rotary."* A conviction with a crack in it is a character;
a conviction without one is a pamphlet. Rule of thumb: every persona carries at
least one hard fact that argues against their own lean, held honestly.

### Concrete anchors

Vague worries produce vague deliberation. Numbers, dates, and named places give
the model something to argue *with*: Carlos's ACA premium is $1,400 a month and
would be $2,800 without the subsidy; the sidewalk outside La Finca has been
cracked for three years; the lease went up 12%. Dana Whitcomb's entire case is
"the bridge is posted at eight tons, Engine 2 weighs nineteen, the detour is
eleven minutes, a room fire doubles every sixty seconds."

Anchor to the town's actual landmarks — they exist in `towns/<town-id>.json`, they
render on the map, and your routine can walk through them. Anchor to other
residents by name. Invented specifics are fine (this is fiction); *unanchored*
specifics are not, because nothing else in the simulation can touch them.

### Relationship webs

Residents deliberate with their neighbors, so a persona with no web has no one to
deliberate with. Three rules:

1. **Targets must resolve.** Name-or-slug, per the lint — see the
   [`relationships`](#relationships--the-structured-half-of-the-web) reference above.
2. **Relationships are bidirectional.** If your resident knows Tom Kowalski, Tom's
   file gets a matching entry in the same PR. The PR template checks for this.
3. **Narrate every relationship in the body, on both sides.** The frontmatter tells
   the engine who seeks whom out and gives the model one line about it. The prose is
   where the two of them have a past.

The gold standard is the same fact seen from two heads. Carlos's frontmatter:
*"Regular customer for 14 years — always pollo a la plancha, no rice, extra
plantains, 20% tip"* — and his body: "You consider him a good man." Cross the
river to Millbrook and watch Dana and Walt share one furnace filter. Dana's idle
thought: *"Walt's furnace filter is due. He'll say he already did it. He didn't.
Bring the good flashlight."* Walt's: *"Dana will be by about the furnace filter. I
already did it. (I did not.)"* That's a relationship — two files, one truth, two
voices.

Disagreement belongs in the web too. Frank DeLuca and his landscaper Tony Mancini
argue politics at the curb over beers, "arguments, beers, mutual respect across
party lines" — cross-lean friendships are where the interesting conversations
happen, and a town where everyone's friends agree with them deliberates like a
group chat.

## The ethics rules

Read [`RESPONSIBLE_USE.md`](../RESPONSIBLE_USE.md) before writing anyone. The
non-negotiable, quoted from its design commitments:

> **Residents are always fictional.** Every persona is a composite informed
> by public demographic data. Contributions depicting real private
> individuals are rejected in review, full stop.

In practice:

- **No real private individuals** — not by name, and not by recognizable
  portrait. If a real person in that town could read your persona and see
  themselves, start over. If the name matches a real person in that town, pick
  another.
- **Real public figures never become residents.** Candidates and officials enter
  a scenario only as sourced scenario data, summarized where necessary from
  public material whose source list readers can independently verify. They never
  speak in an invented conversation.
- **Portraits, not caricatures.** You are writing someone else's neighbor.
  Composite from public demographic data (the shipped towns' `demographics`
  blocks are the pattern), write with empathy, and give the resident the same
  interior complexity you'd want in a portrayal of your own community. Personas
  that demean or caricature a community are a prohibited use, not a style
  problem.
- The new-persona issue template asks you to affirm all of this explicitly —
  it's not boilerplate; reviewers hold submissions to it.

## Submission checklist

The persona lint (`tests/test_persona_lint.py`) enforces the first five; the PR
template asks about the rest. Run `python3 -m pytest tests/test_persona_lint.py -q`
— or `make test` for the full suite — before opening the PR.

- [ ] Frontmatter parses: all required fields present (the loader fails loudly on
      a missing key)
- [ ] `initial_lean` is on the scenario's stance roster (option ids + `undecided`)
- [ ] `town` matches the directory the file lives in, and that town has a
      `towns/<town-id>.json`
- [ ] Every `relationships` target resolves to a resident of the scenario
      (display name or slug)
- [ ] Routine locations name real landmarks from the town file (the lint requires
      ≥80% scenario-wide; aim for all, spend the slack deliberately)
- [ ] Relationships are bidirectional — every referenced resident references
      yours back, in frontmatter and in prose
- [ ] In a shipped package: a look of their own in `cast.json`, like nobody else's in
      town (`tests/test_cast.py`)
- [ ] They have words of their own (`says`). In a shipped package: at least three
      arguments and a line for every moment, none of them shared with another
      resident (`tests/test_words.py`)
- [ ] The voice survives the swap test against its nearest neighbor
- [ ] The persona carries at least one honest fact against its own lean
- [ ] Fictional composite, no real private individual, written with empathy
- [ ] You've watched them run: `township run --scenario <id> --provider mock`

Best first step of all: open a [new persona issue](../.github/ISSUE_TEMPLATE/new_persona.yml)
and pitch the resident in a paragraph before writing the file. It's the
lowest-effort way to find out what gap the town actually needs filled.
