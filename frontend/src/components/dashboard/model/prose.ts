/**
 * prose — the sentences the ledger writes.
 *
 * Past tense for what happened, present for where things stand, and nothing
 * the record does not hold. A sentence is a list of parts, so the page can set
 * a name as a name and an answer with its ring. Pure module.
 */
import { theEvent } from "../../../lib/calendar";
import type { MindChange } from "../../../lib/selectors";
import { LEFT_OUT, sentences, typeset } from "../../../lib/story/cut";
import { capital, count, placePhrase } from "../../../lib/story/words";

export type Part =
  | string
  /** A resident, by name. */
  | { who: string }
  /** An option, or undecided. */
  | { answer: string }
  /** A headline, in quotation marks; `stop` when the sentence ends inside them. */
  | { headline: string; stop?: boolean };

export interface Lexicon {
  undecidedId: string;
  name: (id: string) => string;
  option: (id: string) => string;
  issue: (id: string) => string;
}

/** Clauses set as a list: "a, b and c". */
export function joined(clauses: readonly Part[][]): Part[] {
  return clauses.flatMap((c, i) => (i === 0 ? c : [i === clauses.length - 1 ? " and " : ", ", ...c]));
}

/* ── Where things stand ─────────────────────────────────────── */

export interface Standing {
  /** Residents per answer, undecided included. */
  counts: Readonly<Record<string, number>>;
  optionIds: readonly string[];
  undecidedId: string;
  total: number;
  /** "On day six", "By 1 PM", "By the end". */
  when: string;
  /** The run is over: what people favor is what they favored. */
  over: boolean;
  /** Set once every ballot is in. */
  ballots: { day: string; /** Residents who may vote. */ voters: number; cast: Readonly<Record<string, number>>; stayed: number } | null;
}

export function standingLine(s: Standing): Part[] {
  if (s.total === 0) return ["Nobody has said where they stand yet."];
  const { ballots } = s;
  if (ballots) {
    const voted = ballots.voters - ballots.stayed;
    const who = ballots.voters === s.total ? `of the ${count(s.total)} residents voted` : `of the ${count(ballots.voters)} residents who can vote turned out`;
    const chosen = s.optionIds.filter((id) => (ballots.cast[id] ?? 0) > 0)
      .map((id): Part[] => [`${count(ballots.cast[id])} for `, { answer: id }]);
    if (chosen.length === 0) return [`${ballots.day}, none ${who}.`];
    const rest = ballots.stayed === 0 ? "" : ballots.stayed === 1 ? " The other one did not." : ` The other ${count(ballots.stayed)} did not.`;
    return [`${ballots.day}, ${count(voted)} ${who}: `, ...joined(chosen), ".", rest];
  }
  const held = s.optionIds.filter((id) => (s.counts[id] ?? 0) > 0);
  const undecided = s.counts[s.undecidedId] ?? 0;
  const clauses = held.map((id, i): Part[] => {
    const n = s.counts[id];
    return [`${count(n)} ${i === 0 ? `of the ${count(s.total)} residents ` : ""}${s.over ? "favored" : n === 1 ? "favors" : "favor"} `, { answer: id }];
  });
  if (clauses.length === 0) clauses.push([`none of the ${count(s.total)} residents ${s.over ? "had" : "have"} decided`]);
  else if (undecided > 0) {
    const have = s.over ? "had" : undecided === 1 ? "has" : "have";
    clauses.push([`${count(undecided)} ${have} not decided`]);
  }
  return [`${s.when}, `, ...joined(clauses), "."];
}

/* ── A change of mind ───────────────────────────────────────── */

/** What they did: "leaned toward Mejia", "let go of Hathaway". */
export function changeClause(c: Pick<MindChange, "from" | "to" | "sure" | "again">, lex: Lexicon): Part[] {
  if (c.to === lex.undecidedId) return ["let go of ", { answer: c.from }];
  if (c.from !== lex.undecidedId) return ["left ", { answer: c.from }, " for ", { answer: c.to }];
  if (c.again) return ["went back to ", { answer: c.to }];
  return [c.sure < 55 ? "leaned toward " : "decided on ", { answer: c.to }];
}

/** Because of whom, or what. Null when nothing the record cites points the
 *  way they went, or when all it knows is what they had been near: then it is
 *  better to name nobody. */
export function causeClause(c: MindChange, lex: Lexicon): Part[] | null {
  const top = c.causes[0];
  if (!top || top.way === "against" || c.derived) return null;
  switch (top.kind) {
    case "talk": {
      if (!top.agentId) return ["after a conversation"];
      if (!top.argued || c.place) return ["after talking with ", { who: top.agentId }, c.place ? ` ${placePhrase(c.place)}` : ""];
      // The talk itself was not kept, only which side it took, and over what.
      if (c.to === lex.undecidedId) return ["after ", { who: top.agentId }, " made the case for ", { answer: top.argued.option }];
      return top.argued.issue ? ["after talking with ", { who: top.agentId }, ` about ${lex.issue(top.argued.issue)}`] : ["after ", { who: top.agentId }, " made the case"];
    }
    case "word": return top.agentId ? ["after word from ", { who: top.agentId }] : ["after word from another town"];
    case "news": return top.headline ? ["after reading ", { headline: top.headline }] : ["after the news"];
    case "event":
      if (top.headline) return ["after hearing ", { headline: top.headline }];
      return top.note ? [`after ${theEvent(typeset(top.note))}`] : ["after what happened in town"];
    default: return null;
  }
}

/** What they did and why, to the end of the sentence. */
function deed(c: MindChange, lex: Lexicon): Part[] {
  const cause = causeClause(c, lex);
  const line = [...changeClause(c, lex), ...(cause ? [" ", ...cause] : [])];
  const last = line[line.length - 1];
  if (typeof last !== "string" && "headline" in last) return [...line.slice(0, -1), { ...last, stop: true }];
  return [...line, "."];
}

/** The whole line: who, from what to what, because of whom. */
export function changeLine(c: MindChange, lex: Lexicon): Part[] {
  return [{ who: c.agentId }, " ", ...deed(c, lex)];
}

/** The same line under a heading that has already said who. */
export function changeNote(c: MindChange, lex: Lexicon): Part[] {
  const [verb, ...rest] = deed(c, lex);
  return [capital(verb as string), ...rest];
}

/* ── What they said ─────────────────────────────────────────── */

/** The engine's own words about someone, not theirs. */
const SHORTHAND = /^(?:Starting out |Still )?(?:leaning|undecided)\b.{0,40}\.?$|^Initial impression$| made the case for [\w-]+| → [\w-]+(?: on [\w-]+)?$/i;
/** Sentences that talk about the machinery instead of the town. */
const MACHINERY = /\b(?:rounds?|check-?ins?|simulation|dealbreaker|data points?)\b/i;
/** A quotation is a moment, not a column. */
const QUOTE_MAX = 300;

/** Their own words, from the first sentence on, stopping where one ends. */
export function quoteFrom(said: string | null): string | null {
  if (!said || SHORTHAND.test(said)) return null;
  const text = typeset(said.replace(/\s+/g, " ").trim());
  const whole = sentences(text).filter((u) => u.ends && !/…$/.test(text.slice(u.from, u.to))).map((u) => text.slice(u.from, u.to));
  let quote = "";
  for (const s of whole) {
    // Neither about the simulation itself nor across words that were left out.
    if (MACHINERY.test(s) || s.includes(LEFT_OUT)) {
      if (quote) break;
      continue;
    }
    if (quote && quote.length + s.length + 1 > QUOTE_MAX) break;
    quote = quote ? `${quote} ${s}` : s;
  }
  return quote || whole.find((s) => !s.includes(LEFT_OUT)) || null;
}

/** A headline on one line or two, never broken inside "NJ-11". */
export function asHeadline(text: string): string {
  return typeset(text).replace(/(\w)-(?=\d)/g, "$1-\u2060");
}
