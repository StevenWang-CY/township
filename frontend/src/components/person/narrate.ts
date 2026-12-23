/**
 * narrate — the few sentences the page says about somebody itself.
 *
 * Past tense, third person, one idea each, and only what the record holds:
 * where they stood, when it changed, whether they voted. Their own words are
 * quoted elsewhere and never paraphrased here. Pure module.
 */
import { stanceTier } from "../../lib/stance";
import type { DisplayName } from "../../lib/story/names";
import type { PersonRecord, Turn } from "./record";
import { capital, count } from "../../lib/story/words";
import { plainNote, type Lexicon } from "./words";

export interface Stances extends Lexicon {
  undecidedId: string;
}

/** Has/have, is/are: some residents are written as two people. */
const does = (who: DisplayName, one: string, two: string) => (who.plural ? two : one);

export function startTitle(start: Turn, who: DisplayName, s: Stances): string {
  if (start.to === s.undecidedId) return `${who.short} started out undecided`;
  const label = s.optionLabel(start.to);
  return stanceTier({ confidence: start.confidence, undecided: false }) === "leaning"
    ? `${who.short} started out leaning toward ${label}`
    : `${who.short} started out favoring ${label}`;
}

export function turnTitle(turn: Turn, who: DisplayName, s: Stances): string {
  const from = turn.from && turn.from !== s.undecidedId ? s.optionLabel(turn.from) : null;
  if (turn.to === s.undecidedId) return `${who.short} let go of ${from ?? "a first choice"}`;
  const to = s.optionLabel(turn.to);
  if (from) return `${who.short} left ${from} for ${to}`;
  if (turn.returned) return `${who.short} went back to ${to}`;
  switch (stanceTier({ confidence: turn.confidence, undecided: false })) {
    case "leaning": return `${who.short} began to lean toward ${to}`;
    case "likely": return `${who.short} came around to ${to}`;
    default: return `${who.short} settled on ${to}`;
  }
}

/** How things have stood since the last change, or since the start. */
export function sinceThen(record: PersonRecord, who: DisplayName, s: Stances): string | null {
  const anchor = record.turns[record.turns.length - 1] ?? record.start;
  const { latest } = record;
  if (!anchor || !latest || latest.at === anchor.at) return null;
  const drift = latest.confidence - anchor.confidence;
  if (latest.stance === s.undecidedId) return `${who.short} ${does(who, "is", "are")} still undecided.`;
  const label = s.optionLabel(latest.stance);
  const held = record.turns.length === 0
    ? `${who.short} ${does(who, "has", "have")} not moved from ${label}`
    : `${who.short} ${does(who, "has", "have")} stayed with ${label}`;
  if (drift >= 10) return `${held}, and ${does(who, "is", "are")} surer now.`;
  if (drift <= -10) return `${held}, but ${does(who, "is", "are")} less sure now.`;
  return `${held}.`;
}

/** Somebody gave them pause, and they stayed. */
export function heldTitle(other: string, who: DisplayName): string {
  return `${who.short} heard ${other} out, and stayed`;
}

export interface BallotWords {
  title: string;
  /** The narrator's, after it. */
  line: string | null;
  /** What they told themselves at the polls. */
  thought: string | null;
  /** What they said aloud, outside them. */
  said: string | null;
}

/** The ballot, or why there was none. */
export function ballotWords({ ballot }: PersonRecord, who: DisplayName, canVote: boolean, s: Stances): BallotWords | null {
  if (!ballot) return null;
  const { option, words, cast } = ballot;
  const label = option && s.optionLabel(option);
  const none = { line: null, thought: null, said: null };
  if (!cast || !canVote) {
    return { ...none, title: `${who.short} could not vote`, line: label && `Would have chosen ${label}.`, said: (!cast && words) || null };
  }
  if (!label) return { ...none, title: /blank/i.test(words) ? `${who.short} left the ballot blank` : `${who.short} did not make it to the polls` };
  // "Went with Mejia" and "Mejia, in the end." only repeat the title.
  const thought = /^(?:Went|Stuck) with/.test(words) ? ""
    : (words.startsWith(label) ? words.slice(label.length).replace(/^(?:, in the end)?\.\s*/, "") : plainNote(words, s));
  return { ...none, title: `${who.short} voted for ${label}`, thought: thought || null };
}

/** "Two talks and a headline" */
export function dayTally(talks: number, news: number): string {
  const parts: string[] = [];
  if (talks > 0) parts.push(talks === 1 ? "one talk" : `${count(talks)} talks`);
  if (news > 0) parts.push(news === 1 ? "a headline" : `${count(news)} headlines`);
  return capital(parts.join(" and "));
}

