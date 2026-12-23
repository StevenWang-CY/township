/**
 * build — a recording and its scenario in, one story per town out.
 *
 * Three passes. First the moments the story cannot do without: every change of
 * mind of a written resident with the conversation that caused it, whatever the
 * editor's notes insist on, and election day. Then the best of the rest, until
 * the town has had its ten or twelve minutes. Then everything is laid end to
 * end, with room to breathe between, so the steps cover the recording exactly.
 * No clock, no dice: the same input always gives the same bytes.
 */
import type { SimulationEvent } from "../../types/messages";
import { checkStory } from "./check.ts";
import { judge, journeys, stageable, type Judged } from "./direct.ts";
import { captionForDay, castOf, everyone, newTold } from "./narrate.ts";
import { isCountNote, isNewsNote, isTalkNote, isTurnNote, isVoteNote, type Notes, type TownNotes } from "./notes.ts";
import { TIMES, captionMs } from "./pace.ts";
import { homeOf, isPageTurn, isVoice, readRecording, turnsOf, type Headline, type Recording, type Shift, type Talk } from "./record.ts";
import { causesOf, countStep, newsStep, talkStep, turnStep, voteStep, type Stage } from "./scenes.ts";
import { isScene, type RiverPoint, type StoryDay, type StoryScene, type StoryStep, type TownStory } from "./types.ts";
import { typeset } from "./cut.ts";
import { Count, capital, daysBetween } from "./words.ts";

/** The parts of a scenario package a story needs. */
export interface Package {
  id: string;
  options: ReadonlyArray<{ id: string; label: string; name: string }>;
  undecidedId: string;
  towns: ReadonlyArray<{ id: string; name: string }>;
  decisionDay: string | null;
  /** The campaign calendar's roles: day number to what it is. */
  marks: Readonly<Record<number, StoryDay["mark"]>>;
  /** Persona text by resident id. */
  personas: Readonly<Record<string, string>>;
  /** Everything the package itself says, for telling hearsay from headlines. */
  commonGround: string;
}

/** A persona may say `can_vote: false` outright. Failing that, its prose may:
 *  "You cannot vote.", "unable to vote but deeply affected". Not "we can't
 *  vote based on fear". */
export function canVote(persona: string): boolean {
  const field = /^can_vote:\s*(true|false)\b/m.exec(persona);
  if (field) return field[1] === "true";
  return !/\b(?:[Yy]ou|I) (?:cannot|can’t|can't|can not) vote\b(?! (?:for|on|based|against|with|because)\b)/.test(persona)
    && !/\b(?:[Cc]annot|[Uu]nable to|[Ii]neligible to|[Nn]ot eligible to) vote\b(?=[.,;—]| but\b)/.test(persona);
}

/** Playing time to aim for, from the length of the recording. */
const targetMs = (days: number): number => 60_000 + 30_500 * Math.max(days, 4);

export function buildStories(feed: string, events: SimulationEvent[], pack: Package, notes: Notes = {}): Record<string, TownStory> {
  const rec = readRecording(events);
  const far = journeys(rec, pack.undecidedId);
  const judged = judge(rec, far, pack.undecidedId, pack.commonGround);
  const voteless = new Set(Object.keys(pack.personas).filter((id) => !canVote(pack.personas[id])));
  const out: Record<string, TownStory> = {};
  for (const town of rec.towns) {
    const stage: Stage = {
      rec, far, townName: pack.towns.find((t) => t.id === town)?.name ?? town, undecided: pack.undecidedId, options: pack.options, told: newTold(),
      cast: castOf({ roster: rec.roster, options: pack.options, undecidedId: pack.undecidedId, places: notes.places, topics: notes.topics }),
      eligible: (id) => !voteless.has(id),
    };
    const story = buildTown(feed, town, stage, judged, pack, notes.recordings?.[feed]?.[town] ?? {});
    checkStory(story, rec);
    out[town] = story;
  }
  return out;
}

/* ── Choosing ─────────────────────────────────────────────── */

interface Plan { talks: Map<string, { talk: Talk; turnAt?: Shift }>; turns: Shift[] }

const overlaps = (a: Talk, b: Talk) => a.start < b.end && b.start < a.end;
/** One thing at a time: no other scene may happen while this talk is on. */
const free = (talk: Talk, plan: Plan): boolean => ![...plan.talks.values()].some((t) => t.talk !== talk && overlaps(t.talk, talk))
  && !plan.turns.some((s) => s.at >= talk.start && s.at < talk.end);

/** The conversation to blame, if it can be shown: the first cited cause, in
 *  the order the story tells them, that happened here and fits. */
function causeOf(stage: Stage, s: Shift, town: string, plan: Plan): Talk | null {
  for (const c of causesOf(stage, s)) {
    const talk = c.talkId ? stage.rec.talk.get(c.talkId) : undefined;
    if (!talk || talk.end > s.at || !stageable(stage.rec, talk, town)) continue;
    if (plan.talks.get(talk.id)?.turnAt || !free(talk, plan)) continue;
    return talk;
  }
  return null;
}

function mustTell(stage: Stage, town: string, notes: TownNotes): Plan {
  const { rec } = stage;
  const plan: Plan = { talks: new Map(), turns: turnsOf(rec, town) };
  for (const { turn } of (notes.scenes ?? []).filter(isTurnNote)) {
    if (!plan.turns.some((s) => s.at === turn)) throw new Error(`notes: nobody in ${town} changes their mind at event ${turn}`);
  }
  for (const n of (notes.scenes ?? []).filter(isTalkNote)) {
    const talk = rec.talk.get(n.talk);
    if (!talk || talk.town !== town) throw new Error(`notes: no conversation ${n.talk} in ${town}`);
    const seen = n.say?.length === 0 && talk.here && talk.people.every((p) => isVoice(rec.people.get(p)));
    if (!seen && !stageable(rec, talk, town)) throw new Error(`notes: conversation ${n.talk} cannot be staged in ${town}`);
    if (!free(talk, plan)) throw new Error(`notes: ${n.talk} in ${town} happens during another scene; keep one of them`);
    plan.talks.set(talk.id, { talk });
  }
  // Strongest claims first, so that when two causes collide the clearer wins.
  const weight = (s: Shift) => Math.max(0, ...s.influences.filter((x) => x.kind === "conversation").map((x) => x.weight));
  for (const s of [...plan.turns].sort((a, b) => weight(b) - weight(a) || a.at - b.at)) {
    const talk = causeOf(stage, s, town, plan);
    if (talk) plan.talks.set(talk.id, { talk, turnAt: s });
  }
  return plan;
}

/** How much telling this now would repeat what was just told. */
function fatigue(talk: Talk, chosen: Talk[]): number {
  let f = 0;
  for (const c of chosen) {
    const apart = Math.abs(c.round - talk.round);
    const pair = c.people.length === talk.people.length && c.people.every((p) => talk.people.includes(p));
    if (pair) f = Math.max(f, 0.24 * (1 - apart / 14));
    if (c.people.some((p) => talk.people.includes(p))) f = Math.max(f, 0.1 * (1 - apart / 5));
    if (c.topic === talk.topic) f = Math.max(f, 0.14 * (1 - apart / 20));
  }
  return Math.max(0, f);
}

/** Days since anything was told; a long silence is worth breaking. */
function silence(talk: Talk, busy: number[]): number {
  return Math.min(0.24, 0.05 * Math.min(...busy.map((d) => Math.abs(d - talk.day)), 9));
}

/* ── Building one town ────────────────────────────────────── */

function buildTown(feed: string, town: string, stage: Stage, judged: Map<string, Judged>, pack: Package, notes: TownNotes): TownStory {
  const { rec } = stage;
  const skip = new Set(notes.skip ?? []);
  const plan = mustTell(stage, town, notes);

  const make = (talks: Plan["talks"]): StoryScene[] => {
    stage.told = newTold();
    return playScenes(stage, town, { ...plan, talks }, judged, notes, skip);
  };
  // Fill the evening with the best of what is left.
  const spare = rec.talks.filter((t) => stageable(rec, t, town) && !plan.talks.has(t.id) && !skip.has(t.id));
  const target = targetMs(rec.days.length);
  let steps = lay(stage, town, make(plan.talks), pack, notes);
  while (!notes.complete && spare.length > 0) {
    const chosen = [...plan.talks.values()].map((t) => t.talk);
    const busy = [...chosen.map((t) => t.day), ...plan.turns.map((s) => s.day)];
    const best = spare
      .filter((t) => !plan.talks.has(t.id) && free(t, plan))
      .map((t) => ({ t, score: (judged.get(t.id)?.score ?? 0) - fatigue(t, chosen) + silence(t, busy) }))
      .sort((a, b) => b.score - a.score || a.t.start - b.t.start)[0];
    if (!best || best.score < 0.2) break;
    const more = new Map(plan.talks).set(best.t.id, { talk: best.t });
    const longer = lay(stage, town, make(more), pack, notes);
    if (total(longer) > target) break;
    plan.talks = more;
    steps = longer;
  }

  const leads = leadsOf(stage, town, steps, notes);
  const days = daysOf(rec, steps, pack, notes, stage);
  const cannotVote = rec.roster.filter((a) => homeOf(a) === town && !stage.eligible(a.id)).map((a) => a.id);
  return {
    version: 1, scenario: pack.id, feed, town, events: rec.events.length,
    premise: typeset(notes.premise ?? premiseOf(stage, leads, pack, rec)), leads, ...(cannotVote.length > 0 ? { cannotVote } : {}), days, steps, river: riverOf(rec, town), ms: total(steps),
  };
}

const total = (steps: readonly StoryStep[]): number => steps.reduce((n, s) => n + s.ms, 0);

function playScenes(stage: Stage, town: string, plan: Plan, judged: Map<string, Judged>, notes: TownNotes, skip: Set<string>): StoryScene[] {
  const { rec } = stage;
  const noted = notes.scenes ?? [];
  const out: StoryScene[] = [];
  const talks = [...plan.talks.values()].sort((a, b) => a.talk.start - b.talk.start);
  const heard: string[] = [];
  const ballots = rec.ballots.filter((b) => { const a = rec.people.get(b.agent_id); return isVoice(a) && a && homeOf(a) === town; });

  // In the order they happened, so the narrator's memory runs the right way.
  const moments: Array<{ at: number; noted?: string; make: () => StoryScene | null }> = [
    ...talks.map(({ talk, turnAt }) => ({ at: talk.start, make: () => {
      const note = noted.filter(isTalkNote).find((n) => n.talk === talk.id);
      const step = talkStep(stage, talk, judged.get(talk.id), turnAt, note, heard.slice(-10));
      heard.push(...step.lines.map((l) => l.pages.join(" ")));
      return step.lines.length > 0 || note?.say ? step : null;
    } })),
    ...plan.turns.map((s) => ({ at: s.at, make: () => turnStep(stage, s, noted.filter(isTurnNote).find((n) => n.turn === s.at)) })),
    ...headlinesOf(rec, town, plan, notes, skip).map((h) => {
      const note = noted.filter(isNewsNote).find((n) => n.news === h.id);
      const next = Math.min(...talks.filter((t) => t.talk.start > h.at).map((t) => t.talk.start), rec.events.length);
      return { at: h.at, noted: note && `the headline ${h.id}`, make: () => {
        const step = newsStep(stage, h, next, note);
        if (step.reaction) heard.push(step.reaction.text);
        return step;
      } };
    }),
    ...votersOf(stage, ballots, talks.map((t) => t.talk), notes, skip).map((b) => {
      const note = noted.filter(isVoteNote).find((n) => n.vote === b.agent_id);
      return { at: b.at, noted: note && `the ballot of ${b.agent_id}`, make: () => {
        const step = voteStep(stage, b, note);
        if (step.reason) heard.push(step.reason);
        return step;
      } };
    }),
  ];
  const count = rec.results.find((r) => r.town === town);
  if (count) {
    const clock = rec.beats.get(town)?.find((b) => b.start <= count.at && count.at < b.end)?.clock ?? null;
    const to = (rec.results.find((r) => r.town === null)?.at ?? count.at) + 1;
    const leads = leadsFrom(rec, town, plan);
    moments.push({ at: count.at, make: () => countStep(stage, count.at, to, clock, leads, heard, noted.find(isCountNote)) });
  }
  moments.sort((a, b) => a.at - b.at);
  let end = 0;
  for (const m of moments) {
    // What lands in the middle of a staged talk goes by underneath it.
    if (m.at < end) {
      if (m.noted) throw new Error(`notes: ${m.noted} in ${town} happens during another scene; keep one of them`);
      continue;
    }
    const step = m.make();
    if (!step) continue;
    out.push(step);
    end = step.to;
  }
  return out;
}

/** The headlines this town would remember: the ones a change of mind cites,
 *  and the few that hit home. The rest go by with the day. */
function headlinesOf(rec: Recording, town: string, plan: Plan, notes: TownNotes, skip: Set<string>): Headline[] {
  const noted = new Set((notes.scenes ?? []).filter(isNewsNote).map((n) => n.news));
  const cited = new Set(plan.turns.flatMap((s) => s.influences.filter((x) => x.kind === "news" && x.weight >= 0.4).map((x) => x.ref.replace(/^news:/, ""))));
  const counted = rec.results[0]?.at ?? Infinity;
  const here = rec.headlines.filter((h) => h.town === town && h.at < counted && !skip.has(h.id));
  for (const id of noted) if (!here.some((h) => h.id === id)) throw new Error(`notes: no headline ${id} in ${town}`);
  const must = here.filter((h) => noted.has(h.id) || cited.has(h.id));
  if (notes.complete) return must;
  const heat = (h: Headline) => {
    const voices = h.reactions.filter((r) => isVoice(rec.people.get(r.agent_id)));
    return voices.length === 0 ? 0 : voices.filter((r) => r.emotional_response === "angry" || r.emotional_response === "anxious").length / voices.length;
  };
  const rest = here.filter((h) => !must.includes(h) && heat(h) >= 0.6).sort((a, b) => heat(b) - heat(a) || a.at - b.at);
  return [...must, ...rest.slice(0, Math.max(0, 3 - must.length))];
}

/** Whose ballot is worth walking to: the people we know, and the ones with
 *  none, who stand outside. */
function votersOf(stage: Stage, ballots: Recording["ballots"], talks: Talk[], notes: TownNotes, skip: Set<string>): Recording["ballots"] {
  const insisted = (notes.scenes ?? []).filter(isVoteNote).map((n) => n.vote);
  for (const id of insisted) if (!ballots.some((b) => b.agent_id === id)) throw new Error(`notes: no ballot for ${id}`);
  if (notes.complete) return ballots.filter((b) => insisted.includes(b.agent_id));
  const seen = (id: string) => talks.filter((t) => t.people.includes(id)).length;
  const worth = (b: Recording["ballots"][number]) => (insisted.includes(b.agent_id) ? 9 : 0) + (stage.eligible(b.agent_id) ? 0 : 2)
    + seen(b.agent_id) / 4 + (stage.far.get(b.agent_id) ?? 0) + (b.option === null ? 0.5 : 0);
  const best = [...ballots].filter((b) => !skip.has(b.agent_id)).sort((a, b) => worth(b) - worth(a) || a.at - b.at).slice(0, 5);
  return best.sort((a, b) => a.at - b.at);
}

/* ── Laying it end to end ─────────────────────────────────── */

function lay(stage: Stage, town: string, scenes: StoryScene[], pack: Package, notes: TownNotes): StoryStep[] {
  const { rec } = stage;
  const steps: StoryStep[] = [];
  const cards = rec.days.map((d) => {
    let to = d.at;
    while (to < rec.events.length && isPageTurn(rec.events[to])) to++;
    return { d, from: d.at, to: Math.max(to, d.at + 1) };
  });
  let at = 0;
  const pass = (to: number, ms: number): void => {
    if (to > at) steps.push({ kind: "pass", from: at, to, ms });
    else if (steps.length > 0) steps[steps.length - 1].ms += Math.min(ms, 1500);
    at = to;
  };
  let first = true;
  const told = newTold();
  cards.forEach((card, i) => {
    const until = cards[i + 1]?.from ?? rec.events.length;
    const today = scenes.filter((s) => s.from >= card.from && s.from < until);
    const own = notes.days?.[String(card.d.day)];
    const date = captionForDay(dayFacts(stage, town, card.d, pack), told);
    const line = own?.line !== undefined ? typeset(own.line) : date.line;
    const from = at;
    // Nothing may be asked of the viewer while a page is turning.
    const to = Math.min(card.to, today[0]?.from ?? card.to);
    steps.push({ kind: "card", from, to, ms: line ? captionMs(line) + 700 : TIMES.card, day: card.d.day, title: date.title, ...(line ? { line } : {}) });
    at = to;
    today.forEach((s, k) => {
      const before = today[k - 1];
      pass(s.from, first ? TIMES.opening : quietBefore(rec, before, s));
      steps.push(s);
      at = s.to;
      first = false;
    });
    const over = i === cards.length - 1;
    pass(until, over ? TIMES.farewell : today.length === 0 ? TIMES.quietDay : TIMES.dusk + (today.at(-1)?.kind === "turn" ? 1200 : 0));
  });
  return steps;
}

/** The space before a scene says how it belongs to the last one. */
function quietBefore(rec: Recording, before: StoryScene | undefined, next: StoryScene): number {
  if (!before) return TIMES.dawn;
  if (next.kind === "turn" && before.kind === "talk" && before.turned === next.agentId) return TIMES.sinkIn;
  if (next.kind === "vote" && before.kind === "vote" && rec.roundOf[before.from] === rec.roundOf[next.from]) return TIMES.queue;
  if (before.kind === "turn") return TIMES.settle;
  return rec.roundOf[before.from] === rec.roundOf[next.from] ? TIMES.between : TIMES.betweenBeats;
}

/* ── Days, river, premise, leads ──────────────────────────── */

function dayFacts(stage: Stage, town: string, d: Recording["days"][number], pack: Package) {
  const { rec } = stage;
  const label = rec.beats.get(town)?.find((b) => b.day === d.day && b.label)?.label ?? null;
  const left = d.date && pack.decisionDay ? daysBetween(d.date, pack.decisionDay) : null;
  const latest = new Map<string, string>();
  for (const s of rec.shifts) if (s.at < d.at && s.town === town) latest.set(s.agentId, s.now);
  const undecided = [...latest.values()].filter((o) => o === pack.undecidedId).length;
  return { day: d.day, date: d.date, only: rec.days.length === 1, label, left, undecided: latest.size > 0 ? undecided : null, town: stage.townName };
}

function daysOf(rec: Recording, steps: StoryStep[], pack: Package, notes: TownNotes, stage: Stage): StoryDay[] {
  return rec.days.map((d, i) => {
    const until = rec.days[i + 1]?.at ?? rec.events.length;
    const today = steps.filter((s) => s.from >= d.at && s.from < until && isScene(s)) as StoryScene[];
    // What people would say happened: a mind changed, else the talk they had.
    const best = today.find((s) => s.kind === "turn") ?? today.find((s) => s.kind === "count") ?? today.find((s) => s.kind === "talk") ?? today[0];
    const label = [...rec.beats.values()].flat().find((b) => b.day === d.day && b.label)?.label;
    const title = notes.days?.[String(d.day)]?.title ?? label ?? best?.title ?? "A quiet day";
    const mark = pack.marks[d.day];
    return { day: d.day, date: d.date, at: d.at, title: typeset(title).replace(/\.$/, ""), ...(mark && stage.rec.dated ? { mark } : {}) };
  });
}

function riverOf(rec: Recording, town: string): RiverPoint[] {
  const own = rec.roster.filter((a) => homeOf(a) === town);
  const stance = new Map(own.map((a) => [a.id, a.opinion.candidate]));
  const tally = (): Record<string, number> => {
    const counts: Record<string, number> = {};
    for (const o of stance.values()) counts[o] = (counts[o] ?? 0) + 1;
    return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  };
  const out: RiverPoint[] = [{ at: 0, day: rec.days[0]?.day ?? 1, counts: tally() }];
  const shifts = rec.shifts.filter((s) => stance.has(s.agentId));
  let i = 0;
  for (const beat of rec.beats.get(town) ?? []) {
    for (; i < shifts.length && shifts[i].at < beat.end; i++) stance.set(shifts[i].agentId, shifts[i].now);
    const counts = tally();
    const last = out[out.length - 1];
    if (JSON.stringify(counts) !== JSON.stringify(last.counts)) out.push({ at: beat.end, day: beat.day, counts });
  }
  return out;
}

function presence(id: string, scenes: readonly StoryScene[]): number {
  return scenes.reduce((n, s) => n + (s.kind === "talk" ? Number(s.people.includes(id)) : s.kind === "turn" ? 1.5 * Number(s.agentId === id)
    : s.kind === "vote" ? 0.5 * Number(s.agentId === id) : 0), 0);
}

function leadsOf({ rec, far }: Stage, town: string, steps: StoryStep[], notes: TownNotes): string[] {
  const scenes = steps.filter(isScene);
  const known = notes.leads ?? rec.roster.filter((a) => homeOf(a) === town && isVoice(a) && presence(a.id, scenes) > 0).map((a) => a.id);
  const ranked = [...known].sort((a, b) => presence(b, scenes) - presence(a, scenes) || (far.get(b) ?? 0) - (far.get(a) ?? 0) || a.localeCompare(b));
  const rest = rec.roster.filter((a) => homeOf(a) === town && isVoice(a) && !ranked.includes(a.id)).map((a) => a.id);
  return [...ranked, ...rest].slice(0, Math.max(3, Math.min(6, ranked.length)));
}

function leadsFrom(rec: Recording, town: string, plan: Plan): string[] {
  const n = new Map<string, number>();
  for (const { talk } of plan.talks.values()) for (const p of talk.people) n.set(p, (n.get(p) ?? 0) + 1);
  for (const s of plan.turns) n.set(s.agentId, (n.get(s.agentId) ?? 0) + 2);
  return rec.roster.filter((a) => homeOf(a) === town && isVoice(a)).map((a) => a.id).sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
}

/** Without a hand-written one: who, where, and how long they have. */
function premiseOf(stage: Stage, leads: string[], pack: Package, rec: Recording): string {
  const names = everyone(leads.slice(0, 3), stage.cast);
  const live = leads.length === 1 && !stage.cast.plural(leads[0]) ? "lives" : "live";
  const start = rec.days[0]?.date;
  const left = start && pack.decisionDay ? daysBetween(start, pack.decisionDay) : null;
  const open = rec.roster.filter((a) => leads.includes(a.id) && a.opinion.candidate === stage.undecided).length;
  const time = left && left > 0 ? `${Count(left)} days to decide.` : "One day to decide.";
  return `${names} ${live} in ${stage.townName}. ${open > 0 ? `${capital(time)} Not all of them have made up their minds.` : time}`;
}
