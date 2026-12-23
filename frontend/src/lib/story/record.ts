/**
 * record — a recording, read the way a storyteller needs it.
 *
 * The engine emits one long list with every town interleaved. This turns it
 * into days, beats, conversations and changes of mind, and works out where
 * everybody was at each moment. It adds nothing: every value here points back
 * at the event it came from.
 */
import type {
  AgentState, BallotCastEvent, InfluenceRef, NewsReaction, Opinion, OpinionTrigger, RunPlanEntry, SimulationEvent,
} from "../../types/messages";
import { isStock } from "./stock.ts";

/** One round of one town: a morning, a midday, an evening. */
export interface Beat {
  round: number;
  day: number;
  date: string | null;
  weekday: string | null;
  beat: string | null;
  label: string | null;
  clock: string | null;
  /** Its `round_started`, and one past its `round_ended` (or the town's next
   *  `round_started`, in a recording that never says a round is over). */
  start: number;
  end: number;
}

export interface Talk {
  id: string;
  people: string[];
  town: string;
  place: string;
  topic: string;
  round: number;
  day: number;
  /** Its `conversation_started`, and one past its `conversation_ended`. */
  start: number;
  end: number;
  /** Indices of its lines, in order. */
  lines: number[];
  /** Everyone in it was in this town at the time. */
  here: boolean;
  /** Any of it is the engine's own stock phrasing. */
  stock: boolean;
  /** Times these same people had already talked. */
  before: number;
  /** Where each of them stood when it began. */
  stances: Record<string, { option: string; confidence: number }>;
}

/** An `opinion_changed`, whether or not the stance itself moved. */
export interface Shift {
  at: number;
  agentId: string;
  /** Home town. */
  town: string;
  round: number;
  day: number;
  was: string | null;
  now: string;
  from: number;
  to: number;
  reasoning: string;
  trigger: OpinionTrigger | null;
  influences: InfluenceRef[];
}

export interface Headline {
  /** The town's own `news_injected`. */
  at: number;
  /** One past the town's last reaction to it in the same beat. */
  end: number;
  id: string;
  headline: string;
  town: string;
  day: number;
  round: number;
  reactions: Array<{ at: number } & NewsReaction>;
}

export interface Recording {
  events: SimulationEvent[];
  roster: AgentState[];
  people: Map<string, AgentState>;
  towns: string[];
  plan: Map<number, RunPlanEntry>;
  /** The recording has a calendar: days with dates. */
  dated: boolean;
  days: Array<{ day: number; date: string | null; weekday: string | null; at: number }>;
  beats: Map<string, Beat[]>;
  talks: Talk[];
  talk: Map<string, Talk>;
  shifts: Shift[];
  headlines: Headline[];
  ballots: Array<{ at: number; day: number; round: number } & BallotCastEvent>;
  results: Array<{ at: number; town: string | null }>;
  /** Round and day in progress at an event. */
  roundOf: number[];
  dayOf: number[];
}

/** Everything that happens before anyone moves: the page turning. */
const PAGE_TURN = new Set(["simulation_started", "weather_changed", "round_started", "world_clock_tick"]);
export const isPageTurn = (e: SimulationEvent): boolean => PAGE_TURN.has(e.type);

/** Residents written in the scenario package, as opposed to generated ones. */
export const isVoice = (a: AgentState | undefined): boolean => Boolean(a) && a?.tier !== "neighbor";
export const homeOf = (a: AgentState): string => a.home_town ?? a.town;

export function readRecording(events: SimulationEvent[]): Recording {
  const started = events.find((e) => e.type === "simulation_started");
  const roster = started?.type === "simulation_started" ? started.agents : [];
  const people = new Map(roster.map((a) => [a.id, a]));
  const plan = new Map((started?.type === "simulation_started" ? started.plan ?? [] : []).map((p) => [p.round, p]));

  const rec: Recording = {
    events, roster, people, plan,
    towns: started?.type === "simulation_started" ? started.towns : [],
    dated: false, days: [], beats: new Map(), talks: [], talk: new Map(), shifts: [], headlines: [], ballots: [], results: [],
    roundOf: [], dayOf: [],
  };
  readBeats(rec);
  readTalks(rec);
  readShifts(rec);
  readNews(rec);
  events.forEach((e, at) => {
    if (e.type === "ballot_cast") rec.ballots.push({ ...e, at, day: rec.dayOf[at] });
    else if (e.type === "election_result") rec.results.push({ at, town: e.town });
  });
  return rec;
}

function readBeats(rec: Recording): void {
  const { events } = rec;
  const clocks = new Map<string, string>();
  let round = 0;
  let day = 1;
  events.forEach((e, at) => {
    if (e.type === "round_started") {
      round = e.round;
      if (typeof e.day === "number") { day = e.day; rec.dated = true; }
      const town = e.town ?? rec.towns[0] ?? "";
      const beats = rec.beats.get(town) ?? [];
      const last = beats.at(-1);
      if (last) last.end = Math.min(last.end, at);
      beats.push({
        round, day, date: e.date ?? null, weekday: e.weekday ?? null, beat: e.beat ?? null, label: e.label ?? null,
        clock: null, start: at, end: events.length,
      });
      rec.beats.set(town, beats);
      if (!rec.days.some((d) => d.day === day)) {
        // The page starts to turn a little before the round does: the new
        // day's weather and clock come first.
        let first = at;
        while (first > 0 && isPageTurn(events[first - 1]) && events[first - 1].type !== "round_started") first--;
        rec.days.push({ day, date: e.date ?? null, weekday: e.weekday ?? null, at: rec.days.length === 0 ? 0 : first });
      }
    } else if (e.type === "world_clock_tick") {
      const clock = `${String(e.hour).padStart(2, "0")}:${String(e.minute).padStart(2, "0")}`;
      const beat = rec.beats.get(e.town ?? "")?.at(-1);
      if (beat && beat.clock === null) beat.clock = clock;
      clocks.set(e.town ?? "", clock);
    } else if (e.type === "round_ended") {
      const beat = rec.beats.get(e.town ?? rec.towns[0] ?? "")?.at(-1);
      if (beat) beat.end = at + 1;
    }
    rec.roundOf.push(round);
    rec.dayOf.push(day);
  });
}

function readTalks(rec: Recording): void {
  const { events, people } = rec;
  const at = new Map(rec.roster.map((a) => [a.id, a.town]));
  const stance = new Map(rec.roster.map((a) => [a.id, { option: a.opinion.candidate, confidence: a.opinion.confidence }]));
  const open: Talk[] = [];
  const met = new Map<string, number>();
  events.forEach((e, i) => {
    switch (e.type) {
      case "agent_moved":
        at.set(e.agent_id, e.town);
        break;
      case "opinion_changed":
        stance.set(e.agent_id, { option: e.new_opinion.candidate, confidence: e.new_opinion.confidence });
        break;
      case "conversation_started": {
        const c = e.conversation;
        const key = [...c.participants].sort().join("|");
        const talk: Talk = {
          id: c.id, people: c.participants, town: c.town, place: c.location, topic: c.topic, round: rec.roundOf[i], day: rec.dayOf[i],
          start: i, end: i + 1, lines: [], stock: false, before: met.get(key) ?? 0,
          here: c.participants.every((p) => at.get(p) === c.town),
          stances: Object.fromEntries(c.participants.map((p) => [p, stance.get(p) ?? { option: "", confidence: 0 }])),
        };
        met.set(key, talk.before + 1);
        rec.talks.push(talk);
        rec.talk.set(c.id, talk);
        open.push(talk);
        break;
      }
      case "agent_speech": {
        if (e.text.startsWith("Re: ")) break;
        const talk = e.conversation_id ? rec.talk.get(e.conversation_id) : talkOfLine(rec, open, e.agent_id, e.text);
        if (!talk || !talk.people.includes(e.agent_id)) break;
        talk.lines.push(i);
        talk.end = Math.max(talk.end, i + 1);
        if (isStock(e.text)) talk.stock = true;
        break;
      }
      case "conversation_ended": {
        const talk = rec.talk.get(e.conversation_id);
        if (!talk) break;
        talk.end = i + 1;
        open.splice(open.indexOf(talk), 1);
        break;
      }
    }
  });
  for (const t of rec.talks) if (t.people.some((p) => !isVoice(people.get(p)))) t.stock ||= t.lines.length === 0;
}

/** Older recordings do not say which conversation a line belongs to, and let
 *  people hold two at once. It is the one where they name who they are
 *  talking to, and then the one where it is their turn. */
function talkOfLine(rec: Recording, open: readonly Talk[], speaker: string, text: string): Talk | undefined {
  const turn = (t: Talk): number => {
    const last = t.lines.length > 0 ? rec.events[t.lines[t.lines.length - 1]] : null;
    return Number(last?.type === "agent_speech" ? last.agent_id !== speaker : t.people[0] === speaker);
  };
  const named = (t: Talk): number => {
    const names = t.people.filter((p) => p !== speaker).flatMap((p) => rec.people.get(p)?.name.match(/[A-ZÀ-Þ][a-zà-ÿ]{2,}/g) ?? []);
    const at = Math.min(...names.map((n) => text.indexOf(n)).filter((i) => i >= 0), Infinity);
    return at < 40 ? 3 : at < Infinity ? 1.5 : 0;
  };
  return open.filter((t) => t.people.includes(speaker)).sort((a, b) => named(b) + turn(b) - named(a) - turn(a) || a.start - b.start)[0];
}

function readShifts(rec: Recording): void {
  rec.events.forEach((e, at) => {
    if (e.type !== "opinion_changed") return;
    const who = rec.people.get(e.agent_id);
    const old: Opinion | null | undefined = e.old_opinion;
    rec.shifts.push({
      at, agentId: e.agent_id, town: who ? homeOf(who) : e.town, round: rec.roundOf[at], day: rec.dayOf[at],
      was: old?.candidate ?? null, now: e.new_opinion.candidate, from: old?.confidence ?? 0, to: e.new_opinion.confidence,
      reasoning: e.new_opinion.reasoning ?? "", trigger: e.trigger ?? null, influences: e.influences ?? [],
    });
  });
  // The first stance of each resident is where they start, not a change.
  const seen = new Map(rec.roster.map((a) => [a.id, ""]));
  for (const s of rec.shifts) {
    const last = seen.get(s.agentId);
    if (s.was === null && last) s.was = last;
    seen.set(s.agentId, s.now);
  }
}

function readNews(rec: Recording): void {
  const { events } = rec;
  for (const [town, beats] of rec.beats) {
    for (const beat of beats) {
      const known = new Map<string, Headline>();
      // Towns run a beat side by side, so a town's share of it may begin
      // before its own `round_started` has scrolled past the others.
      for (let i = beat.start; i < beat.end; i++) {
        const e = events[i];
        if (e.type === "news_injected" && !known.has(e.headline) && (!e.towns?.length || e.towns.includes(town))) {
          const item: Headline = { at: i, end: i + 1, id: e.news_id ?? e.headline, headline: e.headline, town, day: beat.day, round: beat.round, reactions: [] };
          known.set(e.headline, item);
          rec.headlines.push(item);
        } else if (e.type === "news_reaction" && e.reaction.town === town) {
          const item = known.get(e.reaction.headline);
          if (!item) continue;
          item.reactions.push({ at: i, ...e.reaction });
          item.end = i + 1;
        }
      }
    }
  }
  // Older recordings do not say which town a headline is for, so one meant for
  // the town next door turns up here too, and nobody here reacts to it.
  const heard = new Set(rec.headlines.filter((h) => h.reactions.length > 0).map((h) => `${h.town}|${h.id}`));
  rec.headlines = rec.headlines.filter((h) => h.reactions.length > 0 || !heard.has(`${h.town}|${h.id}`))
    .sort((a, b) => a.at - b.at || a.town.localeCompare(b.town));
}

/** Changes of mind: the stance itself moved. */
export function turnsOf(rec: Recording, town: string): Shift[] {
  return rec.shifts.filter((s) => s.town === town && s.was !== null && s.was !== s.now && isVoice(rec.people.get(s.agentId)));
}
