/**
 * narrate — the narrator, who holds back.
 *
 * Past tense, third person, one idea, 84 characters at most. It says who,
 * where, when, with whom and what the record cites, and nothing else: no
 * adjectives about anyone on a ballot, no predictions, no word about voters.
 * Every name in a caption comes from the scenario or the event.
 *
 * Templates are chosen by a hash of the event, so a replay tells itself the
 * same way twice, and by memory, so it never sounds like a form letter. The
 * builder uses them for recordings; a live run calls the same functions with
 * no story file at all.
 */
import { stayedAway } from "../ballots.ts";
import { fnv1a } from "../hash.ts";
import { displayNames, type Named } from "./names.ts";
import { CAPTION_MAX } from "./pace.ts";
import { Count, capital, clockPhrase, count, list, longDate, placePhrase, shortTopic, shortTownName } from "./words.ts";

/* ── Who and what, as the narrator says it ────────────────── */

export interface Cast {
  name(id: string): string;
  plural(id: string): boolean;
  /** An option's short label, or null for undecided. */
  option(id: string | null | undefined): string | null;
  /** "at the library" */
  at(place: string): string;
  topic(topic: string): string;
}

export interface CastSource {
  roster: readonly Named[];
  options: ReadonlyArray<{ id: string; label: string }>;
  undecidedId: string;
  /** Hand-written ways of saying a place or a subject, when there are any. */
  places?: Readonly<Record<string, string>>;
  topics?: Readonly<Record<string, string>>;
}

export function castOf(source: CastSource): Cast {
  const names = displayNames(source.roster);
  const labels = new Map(source.options.map((o) => [o.id, o.label]));
  return {
    name: (id) => names[id]?.short ?? id,
    plural: (id) => names[id]?.plural ?? false,
    option: (id) => (id && id !== source.undecidedId ? labels.get(id) ?? null : null),
    at: (place) => source.places?.[place] ?? placePhrase(place),
    topic: (topic) => source.topics?.[topic] ?? shortTopic(topic),
  };
}

/** The people themselves, so that a couple is two of them: "Jordan, Carmen and
 *  Alejandro", never "Jordan and Carmen and Alejandro". */
export function everyone(ids: readonly string[], cast: Cast): string {
  return list(ids.flatMap((id) => (cast.plural(id) ? cast.name(id).split(" and ") : [cast.name(id)])));
}

/** What has been said lately. Pass the same one along with every caption. */
export interface Told { used: string[]; about: string[] }
export const newTold = (): Told => ({ used: [], about: [] });

/** No template twice within this many captions. */
export const REST = 12;

interface Template<F> {
  id: string;
  /** Callbacks outrank facts, facts outrank scene-setting. */
  rank: number;
  about: (f: F) => string;
  when?: (f: F) => boolean;
  say: (f: F) => string;
}

/** `must` for the one thing a caption cannot leave out: that a mind changed. */
function tell<F>(templates: ReadonlyArray<Template<F>>, facts: F, seed: string, told: Told, must = false): string | undefined {
  const able = templates
    .filter((t) => !told.used.includes(t.id) && (!t.when || t.when(facts)))
    .map((t) => ({ t, text: t.say(facts), about: t.about(facts) }))
    .filter(({ text }) => text.length <= CAPTION_MAX);
  // Nobody is the subject of three captions running.
  const fresh = able.filter(({ about }) => !(told.about.length >= 2 && told.about.slice(-2).every((a) => a === about)));
  const fits = fresh.length > 0 || !must ? fresh : able;
  if (fits.length === 0) return undefined;
  const best = Math.max(...fits.map(({ t }) => t.rank));
  const pool = fits.filter(({ t }) => t.rank === best);
  const pick = pool.reduce((a, b) => (fnv1a(`${seed}|${b.t.id}`) < fnv1a(`${seed}|${a.t.id}`) ? b : a));
  remember(told, pick.t.id);
  told.about.push(pick.about);
  if (told.about.length > 2) told.about.shift();
  return pick.text;
}

function remember(told: Told, id: string): void {
  told.used.push(id);
  if (told.used.length >= REST) told.used.shift();
}

const was = (plural: boolean) => (plural ? "were" : "was");

/* ── Talks ────────────────────────────────────────────────── */

export interface TalkFacts {
  id: string;
  /** Whoever speaks first comes first. */
  people: readonly string[];
  place: string;
  topic: string;
  beat?: string | null;
  /** Times they had already talked. */
  before?: number;
  /** Their last talk was here too. */
  sameSpot?: boolean;
  /** The opening line is a question. */
  asks?: boolean;
  /** Where each of them stood, by option id. */
  stances?: Readonly<Record<string, string>>;
  /** Whose mind one of them had already changed, and of whom. */
  moved?: { by: string; whom: string } | null;
  /** Someone here who had changed since these two last talked. */
  changed?: { who: string; was: string; now: string } | null;
  /** Whose mind this talk went on to change. Only a recording knows. */
  turned?: string | null;
}

type T = TalkFacts & { cast: Cast; a: string; b: string; A: string; B: string; both: string };

const talkSetups: ReadonlyArray<Template<T>> = [
  { id: "talk.moved", rank: 5, about: (f) => f.moved?.whom ?? f.b, when: (f) => Boolean(f.moved),
    say: (f) => `${f.cast.name(f.moved?.by ?? f.a)} had changed ${f.cast.name(f.moved?.whom ?? f.b)}’s mind once already.` },
  { id: "talk.came", rank: 4, about: (f) => f.changed?.who ?? f.a, when: (f) => Boolean(f.changed && f.cast.option(f.changed.now)),
    say: (f) => `${f.cast.name(f.changed?.who ?? f.a)} had come around to ${f.cast.option(f.changed?.now)} since they last spoke.` },
  { id: "talk.went", rank: 4, about: (f) => f.changed?.who ?? f.a, when: (f) => Boolean(f.changed && !f.cast.option(f.changed.now)),
    say: (f) => `${f.cast.name(f.changed?.who ?? f.a)} had let go of ${f.cast.option(f.changed?.was)} since they last spoke.` },
  { id: "talk.times", rank: 3, about: (f) => f.both, when: (f) => (f.before ?? 0) >= 4,
    say: (f) => `${f.both} had talked ${count(f.before ?? 0)} times by now.` },
  { id: "talk.again", rank: 3, about: (f) => f.both, when: (f) => Boolean(f.sameSpot) && (f.before ?? 0) >= 1,
    say: (f) => `${capital(f.cast.at(f.place))} again, ${f.both}.` },
  { id: "talk.odds", rank: 3, about: (f) => f.both, when: (f) => split(f) === "opposed",
    say: (f) => `${f.A} ${was(f.cast.plural(f.a))} for ${f.cast.option(f.stances?.[f.a])}. ${f.B} ${was(f.cast.plural(f.b))} for ${f.cast.option(f.stances?.[f.b])}.` },
  { id: "talk.half", rank: 2, about: (f) => f.both, when: (f) => split(f) === "half",
    say: (f) => {
      const [sure, not] = f.cast.option(f.stances?.[f.a]) ? [f.a, f.b] : [f.b, f.a];
      return `${f.cast.name(sure)} ${was(f.cast.plural(sure))} leaning toward ${f.cast.option(f.stances?.[sure])}. ${f.cast.name(not)} had not chosen.`;
    } },
  { id: "talk.neither", rank: 2, about: (f) => f.both, when: (f) => split(f) === "neither",
    say: (f) => `Neither ${f.A} nor ${f.B} had chosen yet.` },
  { id: "talk.asked", rank: 2, about: (f) => f.a, when: (f) => Boolean(f.asks), say: (f) => `${f.A} had a question for ${f.B}.` },
  { id: "talk.subject", rank: 1, about: (f) => f.both, say: (f) => `${f.both} got to talking about ${f.cast.topic(f.topic)}.` },
  { id: "talk.found", rank: 1, about: (f) => f.a, say: (f) => `${f.A} found ${f.B} ${f.cast.at(f.place)}.` },
  { id: "talk.met", rank: 1, about: (f) => f.both, say: (f) => `${f.both} met ${f.cast.at(f.place)}.` },
  { id: "talk.hour", rank: 1, about: (f) => f.both, when: (f) => /^(?:morning|midday|evening)$/.test(f.beat ?? ""),
    say: (f) => `${f.beat === "midday" ? "Noon" : capital(f.beat ?? "")}, ${f.cast.at(f.place)}. ${f.both}.` },
  { id: "talk.stopped", rank: 1, about: (f) => f.b, say: (f) => `${f.B} stopped to talk with ${f.A} ${f.cast.at(f.place)}.` },
];

const talkAfters: ReadonlyArray<Template<T>> = [
  { id: "after.stayed", rank: 1, about: (f) => f.turned ?? "", say: (f) => `That stayed with ${f.cast.name(f.turned ?? "")}.` },
  { id: "after.home", rank: 1, about: (f) => f.turned ?? "", say: (f) => `${f.cast.name(f.turned ?? "")} took that home.` },
  { id: "after.back", rank: 1, about: (f) => f.turned ?? "", say: (f) => `${f.cast.name(f.turned ?? "")} would come back to that.` },
  { id: "after.kept", rank: 1, about: (f) => f.turned ?? "", say: (f) => `It was the part ${f.cast.name(f.turned ?? "")} kept.` },
];

function split(f: T): "opposed" | "half" | "neither" | "same" {
  const [x, y] = [f.a, f.b].map((p) => f.cast.option(f.stances?.[p]));
  if (!f.stances || !(f.a in f.stances) || !(f.b in f.stances)) return "same";
  if (x && y) return x === y ? "same" : "opposed";
  return x || y ? "half" : "neither";
}

export interface TalkCaption { title: string; topic: string; setup?: string; after?: string }

export function captionForTalk(facts: TalkFacts, cast: Cast, told: Told = newTold()): TalkCaption {
  const names = facts.people.map(cast.name);
  const f: T = { ...facts, cast, a: facts.people[0], b: facts.people[1] ?? facts.people[0], A: names[0], B: names[1] ?? names[0], both: everyone(facts.people, cast) };
  const topic = cast.topic(facts.topic);
  const title = facts.asks && names.length === 2 ? `${f.A} asked ${f.B} about ${topic}` : `${f.both} on ${topic}`;
  return {
    title: title.length <= 60 ? title : f.both,
    topic,
    setup: tell(talkSetups, f, facts.id, told),
    after: facts.turned ? tell(talkAfters, f, `${facts.id}+`, told) : undefined,
  };
}

/* ── Changes of mind ──────────────────────────────────────── */

export interface TurnFacts {
  /** Anything stable: the event index will do. */
  id: string;
  agentId: string;
  was: string;
  now: string;
  confidence: number;
  /** Options this person has stood behind before, oldest first. */
  past?: readonly string[];
  /** People the record cites, strongest first, and where they said it. */
  by?: ReadonlyArray<{ agentId: string; place?: string }>;
  /** Cited people who had changed their own minds earlier. */
  rippled?: string | null;
  /** The strongest cause was a headline. */
  news?: boolean;
  /** The record says what moved them (older recordings do not). */
  cites?: boolean;
  /** Neighbors they had talked to that day. */
  met?: number;
}

type C = TurnFacts & { cast: Cast; who: string; x: string | null; y: string | null };
const cause = (f: C, i = 0) => (f.by?.[i] ? f.cast.name(f.by[i].agentId) : "");

const turnSetups: ReadonlyArray<Template<C>> = [
  { id: "turn.ripple", rank: 4, about: (f) => f.agentId, when: (f) => Boolean(f.rippled),
    say: (f) => `${f.cast.name(f.rippled ?? "")} had been here before. Now it was ${f.who}’s turn.` },
  { id: "turn.two", rank: 3, about: (f) => f.agentId, when: (f) => (f.by?.length ?? 0) >= 2 && f.by?.[0].agentId !== f.by?.[1].agentId,
    say: (f) => `${cause(f)} had said it. So had ${cause(f, 1)}.` },
  { id: "turn.place", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(f.by?.[0]?.place),
    say: (f) => `What ${cause(f)} said ${f.cast.at(f.by?.[0].place ?? "")} had stayed with ${f.who}.` },
  { id: "turn.still", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(f.by?.length),
    say: (f) => `${f.who} ${was(f.cast.plural(f.agentId))} still thinking about what ${cause(f)} had said.` },
  { id: "turn.back", rank: 2, about: (f) => f.by?.[0]?.agentId ?? f.agentId, when: (f) => Boolean(f.by?.length),
    say: (f) => `It came down to ${cause(f)}.` },
  { id: "turn.news", rank: 5, about: (f) => f.agentId, when: (f) => Boolean(f.news),
    say: (f) => `The headline had followed ${f.who} home.` },
  { id: "turn.paper", rank: 5, about: (f) => f.agentId, when: (f) => Boolean(f.news),
    say: (f) => `${f.who} could not put the news down.` },
  { id: "turn.alone", rank: 1, about: (f) => f.agentId, when: (f) => Boolean(f.cites) && !f.by?.length && !f.news,
    say: (f) => `Nobody had talked ${f.who} into it.` },
  { id: "turn.met", rank: 1, about: (f) => f.agentId, when: (f) => !f.cites && (f.met ?? 0) >= 2,
    say: (f) => `${f.who} had talked to ${count(f.met ?? 0)} people that day.` },
  { id: "turn.heard", rank: 0, about: (f) => f.agentId, say: (f) => `${f.who} had been listening.` },
];

const turnAfters: ReadonlyArray<Template<C>> = [
  { id: "said.again", rank: 3, about: (f) => f.agentId, when: (f) => Boolean(f.y && f.past?.includes(f.now)),
    say: (f) => `${f.who} went back to ${f.y}.` },
  { id: "said.unsure", rank: 3, about: (f) => f.agentId, when: (f) => !f.y && Boolean(f.past?.length),
    say: (f) => `${f.who} ${was(f.cast.plural(f.agentId))} undecided now.` },
  { id: "said.letgo", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(f.x && !f.y), say: (f) => `${f.who} let go of ${f.x}, and did not pick another.` },
  { id: "said.left", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(f.x && f.y), say: (f) => `${f.who} left ${f.x} for ${f.y}.` },
  { id: "said.lean", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(!f.x && f.y) && f.confidence < 55,
    say: (f) => `${f.who} ${was(f.cast.plural(f.agentId))} leaning toward ${f.y} now.` },
  { id: "said.chose", rank: 2, about: (f) => f.agentId, when: (f) => Boolean(!f.x && f.y) && f.confidence >= 55, say: (f) => `${f.who} had decided: ${f.y}.` },
  { id: "said.plain", rank: 1, about: (f) => f.agentId, when: (f) => Boolean(f.y), say: (f) => `By evening ${f.who} ${was(f.cast.plural(f.agentId))} for ${f.y}.` },
  { id: "said.now", rank: 1, about: (f) => f.agentId, when: (f) => Boolean(f.y), say: (f) => `For ${f.who} it was ${f.y} now.` },
  { id: "said.none", rank: 1, about: (f) => f.agentId, when: (f) => !f.y, say: (f) => `By evening ${f.who} did not know which way to go.` },
  { id: "said.lost", rank: 1, about: (f) => f.agentId, when: (f) => Boolean(f.x && !f.y), say: (f) => `${f.who} could not say ${f.x} anymore.` },
];

export interface TurnCaption { title: string; setup?: string; after?: string }

export function captionForTurn(facts: TurnFacts, cast: Cast, told: Told = newTold()): TurnCaption {
  const f: C = { ...facts, cast, who: cast.name(facts.agentId), x: cast.option(facts.was), y: cast.option(facts.now) };
  const title = !f.y ? `${f.who} let go of ${f.x}` : f.x ? `${f.who} left ${f.x} for ${f.y}`
    : f.past?.includes(f.now) ? `${f.who} went back to ${f.y}` : `${f.who} leaned toward ${f.y}`;
  return { title, setup: tell(turnSetups, f, facts.id, told), after: tell(turnAfters, f, `${facts.id}+`, told, true) };
}

/* ── News, ballots, the count ─────────────────────────────── */

export interface NewsFacts { id: string; town: string; beat?: string | null }

const newsLines: ReadonlyArray<Template<NewsFacts>> = [
  { id: "news.reached", rank: 1, about: (f) => f.town, say: (f) => `The news reached ${f.town}.` },
  { id: "news.noon", rank: 1, about: (f) => f.town, when: (f) => f.beat === "midday", say: (f) => `At noon there was news in ${f.town}.` },
  { id: "news.evening", rank: 1, about: (f) => f.town, when: (f) => f.beat === "evening", say: (f) => `That evening there was news in ${f.town}.` },
  { id: "news.talk", rank: 1, about: (f) => f.town, say: (f) => `${f.town} had something new to talk about.` },
];

export function captionForNews(facts: NewsFacts, told: Told = newTold()): { title: string } {
  const f = { ...facts, town: shortTownName(facts.town) };
  return { title: tell(newsLines, f, f.id, told) ?? `The news reached ${f.town}.` };
}

export interface VoteFacts { agentId: string; option: string | null; reason?: string; clock?: string | null; eligible: boolean }

export function captionForVote(facts: VoteFacts, cast: Cast): { title: string } {
  const who = cast.name(facts.agentId);
  if (!facts.eligible) return { title: `${who} had no vote to cast.` };
  if (facts.option) return { title: `${who} voted${facts.clock ? ` ${clockPhrase(facts.clock)}` : ""}.` };
  return { title: stayedAway(facts) ? `${who} did not make it to the polls.` : `${who} left the ballot blank.` };
}

export function captionForCount(facts: { clock?: string | null; town: string }): { title: string } {
  const at = clockPhrase(facts.clock ?? null);
  const town = shortTownName(facts.town);
  return { title: at ? `${capital(at)}, ${town} counted.` : `${town} counted.` };
}

/* ── Days ─────────────────────────────────────────────────── */

export interface DayFacts {
  day: number;
  date: string | null;
  /** The recording is this one day and no other. */
  only?: boolean;
  /** The calendar's own name for the day ("Debate night in Montclair"). */
  label?: string | null;
  /** Days until the decision; 0 on the day, negative after. */
  left?: number | null;
  /** Residents of this town still undecided this morning. */
  undecided?: number | null;
  town: string;
}

/** The title is the date; the line is what a neighbor would mention. */
export function captionForDay(facts: DayFacts, told: Told = newTold()): { title: string; line?: string } {
  const title = (facts.date && longDate(facts.date)) || (facts.only ? `One day in ${shortTownName(facts.town)}` : `Day ${count(facts.day)}`);
  const { label, left, undecided } = facts;
  const say = (id: string, line: string) => { remember(told, id); return { title, line }; };
  if (label) return say("day.label", `${label.replace(/\.$/, "")}.`);
  if (left === 0) return say("day.vote", "The day of the vote.");
  if (typeof left === "number" && left > 0 && (facts.day === 1 || left <= 3 || left % 7 === 0)) {
    return say("day.left", left === 1 ? "One day to the vote." : `${Count(left)} days to the vote.`);
  }
  // A countdown may repeat itself. A head count every morning is a poll.
  if (typeof undecided === "number" && undecided > 1 && !told.used.includes("day.open")) {
    return say("day.open", `${Count(undecided)} in ${shortTownName(facts.town)} had not chosen.`);
  }
  return { title };
}
