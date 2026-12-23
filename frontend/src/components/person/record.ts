/**
 * record — one resident's way through a run, as something you can read.
 *
 * From the chronicle and the reducer's opinion history to a page: where they
 * started, each time they changed their mind and what the record says did it,
 * who they have talked with and about what. Everything quoted is a whole
 * recorded sentence; nothing is summarised, guessed or ranked. Pure module.
 */
import { readCauses, type Cause, type OpinionPoint } from "../../lib/attribution";
import { clockTime, theEvent } from "../../lib/calendar";
import { LEFT_OUT, cutLine, keywords, shared, typeset } from "../../lib/story/cut";
import { isStock } from "../../lib/story/stock";
import { capital } from "../../lib/story/words";
import type { Ballot, Chronicle, Entry, NewsTake, Statement, Talk, When } from "./chronicle";
import { finished, isShorthand, opening, plainNote, remains, sentences, type Lexicon } from "./words";

/** What the record says moved them. */
export interface Reason {
  kind: Cause["kind"];
  /** Whoever moved them, when it was somebody. */
  people: string[];
  talk: Talk | null;
  headline: string | null;
  /** The other person's own words that landed. */
  heard: { agentId: string; text: string } | null;
  /** Those words were for somebody else, and they were standing by. */
  overheard: boolean;
  /** The engine's one-line reason, when nobody's words were kept. */
  note: string | null;
}

export interface Turn {
  /** Index of the event in the run. */
  at: number;
  when: When;
  from: string | null;
  to: string;
  confidence: number;
  cause: Reason;
  /** Their own sentence about it, whole. */
  thought: string | null;
  /** Everything they wrote about it that evening. */
  whole: string | null;
  /** They had stood here before. */
  returned: boolean;
}

/** Somebody put the other side to them, and they stayed where they were. */
export interface Held {
  at: number;
  when: When;
  cause: Reason;
}

export interface PersonRecord {
  agentId: string;
  /** Where they stood when the run first asked. */
  start: Turn | null;
  turns: Turn[];
  /** What anybody has put to them since then, in runs that keep it. */
  held: Held | null;
  /** The last thing they said about where they stand. */
  latest: { at: number; when: When; stance: string; confidence: number; dealbreaker: string | null } | null;
  entries: Entry[];
  ballot: Ballot | null;
  /** How often they have talked with each person. */
  talked: Record<string, number>;
}

export interface RecordSource {
  chronicle: Chronicle;
  /** The reducer's trajectory for this resident (complete even in a live run). */
  history: readonly OpinionPoint[];
  before: number;
  /** Written for the scenario, and voiced; not a generated neighbor. */
  written: boolean;
  lexicon: Lexicon;
  /** What people call someone ("Peggy"), to see whom a sentence is about. */
  called: (agentId: string) => string | undefined;
  /** The date of a day of the run, for changes the chronicle came too late
   *  to read (a live town, opened in the middle). */
  dateOf?: (day: number) => string | null;
}

const NOWHEN: When = { day: null, date: null, beat: null, hour: null, minute: null };

/* ── Picking a sentence ─────────────────────────────────────── */

/** Long enough to mean something, short enough to read in one breath. */
const QUOTE_MAX = 240;
const SENTENCE_MAX = 290;

interface Said { text: string; score: number }

/** The part of these lines that answers `about` best, chosen the way the
 *  stage chooses what to play. Only sentences that end. */
function best(lines: readonly string[], about: string, topic: string, options: readonly string[]): Said | null {
  let out: Said | null = null;
  for (const line of lines) {
    const cut = cutLine(finished(line).text, { note: about, topic, options, max: QUOTE_MAX });
    if (!cut) continue;
    const text = cut.pages.join(" ");
    if (/[.!?…][”’)]*$/.test(text) && (!out || cut.score > out.score)) out = { text, score: cut.score };
  }
  return out;
}

/** The sentence of theirs the listener carried away. The note and the thought
 *  usually name it; now and then only the whole entry does. */
export function sentenceThatLanded(lines: readonly string[], note: string, thought: string | null, whole: string | null, topic: string, options: readonly string[]): string | null {
  const first = best(lines, `${note} ${thought ?? ""}`, topic, options);
  const wider = whole ? best(lines, `${note} ${whole}`, "", options) : null;
  return (wider && (!first || wider.score > first.score + 0.3) ? wider : first)?.text ?? null;
}

/** `reason` is their one-line version, clipped by the engine at 160
 *  characters. Find the whole sentence it was cut from, else the one that says
 *  the same thing, else the first they wrote; never a clipped thought. */
export function ownSentence(reason: string | null | undefined, reasoning: string | null | undefined): string | null {
  const line = typeset(reason?.trim() ?? "");
  if (line && !line.endsWith("…") && !line.includes(LEFT_OUT) && !isShorthand(line)) return line;
  const theirs = sentences(finished(reasoning ?? "").text).filter((s) => !isShorthand(s) && !s.includes(LEFT_OUT));
  const head = line.replace(/…$/, "").trim();
  const starts = head ? theirs.find((s) => s.startsWith(head.slice(0, 80))) : undefined;
  if (starts && starts.length <= SENTENCE_MAX) return starts;
  // Some of them write very long sentences. A shorter one close by will do.
  const wanted = keywords(head);
  const near = theirs
    .filter((s) => s.length <= SENTENCE_MAX)
    .map((s) => ({ s, score: shared(wanted, keywords(s)) }))
    .sort((x, y) => y.score - x.score)[0];
  return near && near.score >= 2 ? near.s : starts ?? theirs[0] ?? null;
}

/** Some of them begin by repeating what they were just told: "“…” That was
 *  Amy." The page has quoted it already; the thought is what comes after. */
export function afterTheQuote(thought: string, heard: string): string {
  const m = /^“([^”]+?)[.!?…]*”\s+That was [^.]+\.\s+(?=\S)/.exec(thought);
  return m && heard.includes(m[1]) ? thought.slice(m[0].length) : thought;
}

/* ── Reasons ────────────────────────────────────────────────── */

const ON_REFLECTION: Reason = { kind: "own", people: [], talk: null, headline: null, heard: null, overheard: false, note: null };

/** A line in full, or as much of a long one as answers `about`. */
function inFull(line: string, about: string, options: readonly string[]): string {
  const { text } = finished(line);
  return text.length <= QUOTE_MAX ? text : best([text], about, "", options)?.text ?? opening(text);
}

function reasonFor(agentId: string, from: string, point: OpinionPoint, thought: string | null, whole: string | null, src: RecordSource, undecidedId: string): Reason {
  const { chronicle, before, lexicon } = src;
  const cited = readCauses({ agentId, from, to: point.candidate, influences: point.influences }, {
    participants: (id) => chronicle.talk(id, before)?.people,
    headline: (id, start) => chronicle.headline(`news:${id}`) ?? point.trigger?.headline ?? (start || null),
  }, undecidedId).filter((c) => c.kind !== "own");
  /** What newer runs add: the argument itself, how it reached them, and which
   *  way it pushed, said outright. */
  const citation = (c: Cause) => (c.talkId
    ? point.influences.find((i) => i.how && i.ref === `conv:${c.talkId}` && i.agent_id === c.agentId) : undefined);
  const along = cited.filter((c) => {
    const direction = citation(c)?.direction;
    return direction ? direction === "toward" : c.way === "with";
  });
  const t = point.trigger;
  const inTheirWords = (id: string | null) => {
    const name = id ? src.called(id) : undefined;
    return !!name && !!thought?.includes(name);
  };
  // Whoever their own sentence names, then the strongest that points the way.
  // When none does, whatever the engine says set it off.
  const lead = along.find((c) => inTheirWords(c.agentId))
    ?? along[0]
    ?? (t?.kind === "conversation" ? cited.find((c) => c.talkId === t.conversation_id || (!!c.agentId && !!t.partner_ids?.includes(c.agentId))) : undefined)
    ?? (t?.kind === "news" ? cited.find((c) => c.kind === "news") : undefined);
  if (!lead) {
    const said = !src.written && point.reason && !isShorthand(point.reason) ? `${capital(point.reason.replace(/[.…]+$/, ""))}.` : null;
    return { ...ON_REFLECTION, kind: t?.kind === "god_view" ? "event" : "own", note: said };
  }

  const reason: Reason = { ...ON_REFLECTION, kind: lead.kind, headline: lead.headline };
  if (lead.kind === "event") {
    // What a visitor said had happened reached them as news does.
    if (lead.headline) reason.kind = "news";
    else reason.note = `It came after ${theEvent(lead.note)}.`;
  }
  // Shorthand is only worth repeating when it argues for what happened.
  else if (lead.argued && lead.kind !== "news" && lead.way === "with") reason.note = plainNote(lead.note, lexicon, lead.agentId ? src.called(lead.agentId) : undefined);
  if (lead.kind !== "talk" && lead.kind !== "word") return reason;

  reason.talk = lead.talkId ? chronicle.talk(lead.talkId, before) : null;
  reason.people = lead.agentId ? [lead.agentId] : [];
  // Without the engine's own citation there is nothing to say which line did it.
  if (point.derived || lead.argued || !lead.agentId || !reason.talk) return reason;
  // Nobody is quoted in a sentence the engine filled in for them.
  const theirs = reason.talk.lines.filter((l) => l.agentId === lead.agentId && !isStock(l.text));
  const options = lexicon.optionIds.map(lexicon.optionLabel);
  const exact = citation(lead);
  const line = exact?.argument_id ? theirs.find((l) => l.argument === exact.argument_id) : undefined;
  const said = line
    ? inFull(line.text, `${lead.note} ${thought ?? ""}`, options)
    : sentenceThatLanded(theirs.map((l) => l.text), lead.note, thought, whole, reason.talk.topic, options);
  reason.overheard = exact?.how === "overheard";
  return said ? { ...reason, heard: { agentId: lead.agentId, text: said } } : reason;
}

/** The strongest thing said that day against a view they kept, and where. */
function heldAgainst(agentId: string, statement: Statement, src: RecordSource): Held | null {
  const against = statement.event.held_against;
  if (!against?.agent_id || !against.argument_id) return null;
  const { agent_id: other, argument_id: argument, note = "" } = against;
  for (const talk of src.chronicle.entriesOf(agentId, statement.at).reverse()) {
    if (talk.kind !== "talk") continue;
    const line = talk.lines.find((l) => l.agentId === other && l.argument === argument);
    if (!line) continue;
    const text = inFull(line.text, note, src.lexicon.optionIds.map(src.lexicon.optionLabel));
    return { at: talk.at, when: talk.when, cause: { ...ON_REFLECTION, kind: "talk", people: [other], talk, heard: { agentId: other, text } } };
  }
  return null;
}

/** One is enough to tell, and a retort says little out of its talk: the one
 *  that was put most fully. */
function fullest(held: readonly (Held | null)[]): Held | null {
  const length = (h: Held | null) => h?.cause.heard?.text.length ?? 0;
  return held.reduce((most, h) => (length(h) >= length(most) ? h : most), null);
}

/* ── The record ─────────────────────────────────────────────── */

export function buildRecord(agentId: string, src: RecordSource, undecidedId: string): PersonRecord {
  const statements = new Map<number, Statement>();
  for (const s of src.chronicle.statementsOf(agentId, src.before)) statements.set(s.at, s);

  const start: Turn[] = [];
  const turns: Turn[] = [];
  const stood = new Set<string>();
  let kept: Statement[] = [];
  let latest: PersonRecord["latest"] = null;
  let previous: string | null = null;

  for (const point of src.history) {
    const at = point.eventCursor - 1;
    if (at >= src.before) break;
    const statement = statements.get(at);
    const from = point.from ?? previous;
    const when = statement?.when ?? { ...NOWHEN, day: point.day, date: point.day === null ? null : src.dateOf?.(point.day) ?? null };
    const opinion = statement?.event.new_opinion;
    const first = from === null;
    if (first || from !== point.candidate) {
      const wrote = remains(opinion?.reasoning) ?? "";
      const whole = wrote && !isShorthand(wrote) ? finished(wrote).text : null;
      // Generated neighbors write nothing down; the engine files a label.
      const thought = src.written ? ownSentence(statement?.event.reason ?? point.reason, whole) : null;
      const cause = first ? ON_REFLECTION : reasonFor(agentId, from, point, thought, whole, src, undecidedId);
      const turn: Turn = {
        at, when, from, to: point.candidate, confidence: point.confidence, whole, cause,
        thought: thought && cause.heard ? afterTheQuote(thought, cause.heard.text) : thought,
        returned: stood.has(point.candidate) && point.candidate !== undecidedId,
      };
      if (first) start.push(turn);
      else turns.push(turn);
      kept = [];
    } else if (statement?.event.held_against) kept.push(statement);
    if (from) stood.add(from);
    stood.add(point.candidate);
    previous = point.candidate;
    latest = {
      at, when, stance: point.candidate, confidence: point.confidence,
      dealbreaker: remains(opinion?.dealbreaker),
    };
  }

  const entries = src.chronicle.entriesOf(agentId, src.before);
  const talked: Record<string, number> = {};
  for (const e of entries) {
    if (e.kind !== "talk") continue;
    for (const id of e.people) if (id !== agentId) talked[id] = (talked[id] ?? 0) + 1;
  }
  return {
    agentId, start: start[0] ?? null, turns, latest, entries, talked,
    held: fullest(kept.map((s) => heldAgainst(agentId, s, src))),
    ballot: src.chronicle.ballotOf(agentId, src.before),
  };
}

/* ── Days ───────────────────────────────────────────────────── */

export interface DayOfTalk {
  key: string;
  when: When;
  entries: Entry[];
}

/** Talks and news by day, the latest day first and each day in its own order. */
export function byDay(entries: readonly Entry[]): DayOfTalk[] {
  const days: DayOfTalk[] = [];
  for (const e of entries) {
    const key = e.when.date ?? (e.when.day !== null ? `day-${e.when.day}` : "one-day");
    const last = days[days.length - 1];
    if (last?.key === key) last.entries.push(e);
    else days.push({ key, when: e.when, entries: [e] });
  }
  return days.reverse();
}

/* ── The hour ───────────────────────────────────────────────── */

export interface Stop { time: string; location: string; activity: string }

export function minutesOf(time: string): number | null {
  const at = clockTime(time);
  return at && at.hour * 60 + at.minute;
}

/** Which stop of the day they are at: the last one already begun. Before the
 *  first, the night still belongs to yesterday's last stop. */
export function stopAt(routine: readonly Stop[], hour: number, minute: number): number {
  const now = hour * 60 + minute;
  let at = -1;
  for (let i = 0; i < routine.length; i++) {
    const t = minutesOf(routine[i].time);
    if (t !== null && t <= now) at = i;
  }
  return at >= 0 ? at : routine.length - 1;
}

export type { Entry, NewsTake, Talk, When };
