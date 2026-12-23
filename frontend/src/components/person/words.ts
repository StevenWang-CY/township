/**
 * words — how the interface speaks about one person.
 *
 * A stance as a phrase, a moment as a day and an hour, a recorded sentence as
 * speech. Nothing here rewrites what somebody said: quotes are cut only where
 * a sentence ends, and the only words ever changed are the engine's own notes,
 * where an id stands in for a name. Phrasing the narrator already owns comes
 * from lib/story. Pure module.
 */
import { beatLabel, formatDate } from "../../lib/calendar";
import type { StanceTier } from "../../lib/stance";
import { LEFT_OUT, sentences as unitsOf, typeset } from "../../lib/story/cut";
import { displayNames, type Named } from "../../lib/story/names";
import { capital, count, list } from "../../lib/story/words";
import type { When } from "./chronicle";

/* ── What was said ──────────────────────────────────────────── */

/** Whole sentences, in order, set in real punctuation. A tail that never ends
 *  is left out. */
export function sentences(text: string): string[] {
  const flat = typeset(text.replace(/\s+/g, " ").trim());
  return unitsOf(flat).filter((u) => u.ends).map((u) => flat.slice(u.from, u.to));
}

const ENDS = /[.!?…][”’)"'\]*]*$/;
/** Older recordings slice every line at a fixed length, mid-word. */
const SLICED = { from: 140, to: 165 };

/** Somebody's line, whole. One the recording cut is shown up to its last
 *  finished sentence; if it has none, up to a word, with an ellipsis. */
export function finished(raw: string): { text: string; cut: boolean } {
  // One recorded line carries a scrap of the model's own markup after it.
  const text = raw.replace(/<\/?[a-z_]+[\s\S]*$/, "").trim();
  if (!text || ENDS.test(text)) return { text, cut: false };
  if (text.length < SLICED.from || text.length > SLICED.to) return { text: `${text}.`, cut: false };
  const whole = sentences(text).join(" ");
  if (whole) return { text: whole, cut: true };
  return { text: `${text.slice(0, Math.max(text.lastIndexOf(" "), 1)).replace(/[\s,;:—–-]+$/, "")}…`, cut: true };
}

/** Is there anything left of it, once what was left out is gone? */
export function remains(text: string | null | undefined): string | null {
  return text?.replaceAll(LEFT_OUT, "").trim() ? text.trim() : null;
}

/** As much of a passage as reads in one breath: all of it when it is short,
 *  else whole sentences until it has said something. Never across words that
 *  were left out of the recording. */
export function opening(text: string): string {
  if (text.length <= 160 && !text.includes(LEFT_OUT)) return text;
  let out = "";
  for (const s of sentences(text)) {
    if (s.includes(LEFT_OUT)) { if (out) return out; continue; }
    out = out ? `${out} ${s}` : s;
    if (out.length >= 48) return out;
  }
  return text.includes(LEFT_OUT) && out ? out : text;
}

/* ── Stances ────────────────────────────────────────────────── */

/** "Leaning toward Mejia". The ring beside it says the same in colour. */
export function stanceWords(tier: StanceTier, label: string): string {
  switch (tier) {
    case "undecided": return label;
    case "leaning": return `Leaning toward ${label}`;
    case "likely": return `Mostly for ${label}`;
    case "firm": return `Firmly for ${label}`;
    case "certain": return `Settled on ${label}`;
  }
}

/* ── Days and hours ─────────────────────────────────────────── */

export function clockWords(hour: number, minute: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

/** "Monday, March 30"; null for a recording without a calendar. */
export function dayWords(when: When): string | null {
  return formatDate(when.date, { weekday: "long", month: "long" }) ?? (when.day !== null ? `Day ${when.day}` : null);
}

/** The part of the day, or the clock when the recording has no days. */
export function hourWords(when: When): string | null {
  if (when.date && when.beat) return beatLabel(when.beat).toLowerCase();
  return when.hour !== null ? clockWords(when.hour, when.minute ?? 0) : null;
}

/** "March 30, evening": enough to find the day on the strip below the town. */
export function momentWords(when: When): string | null {
  const day = formatDate(when.date, { month: "long" }) ?? dayWords(when);
  return [day, hourWords(when)].filter(Boolean).join(", ") || null;
}

/* ── The engine's own notes ─────────────────────────────────── */

export interface Lexicon {
  optionIds: string[];
  optionLabel: (id: string) => string;
  /** What an issue is called in the middle of a sentence, if it has a name. */
  issueLabel?: (id: string) => string | null;
}

/** The record's own notes name options and issues by id. Give them their
 *  names back, and people theirs; anything a resident wrote passes through
 *  untouched. */
export function plainNote(note: string, lex: Lexicon, who?: string): string {
  const label = (id: string) => (lex.optionIds.includes(id) ? lex.optionLabel(id) : null);
  const m = /^(.+) made the case for ([\w-]+)(?: on ([\w-]+))?\.?$/.exec(note);
  if (m && label(m[2])) {
    const issue = m[3] && lex.issueLabel?.(m[3]);
    return `${who ?? m[1]} ${issue ? `talked about ${issue}, and ` : ""}made the case for ${label(m[2])}.`;
  }
  const vote = /^((?:Went|Stuck) with|Undecided to the end, so I went with my side:|Fell back on my first instinct:) ([\w-]+)(.*)$/.exec(note);
  if (vote && label(vote[2])) return `${vote[1]} ${label(vote[2])}${vote[3]}`;
  return note;
}

/** Engine shorthand with nothing of the person in it ("Leaning Mejia."). */
export function isShorthand(text: string): boolean {
  return /^(?:Starting out |Still )?(?:leaning|undecided)\b.{0,40}\.$/i.test(text)
    || / made the case for [\w-]+/.test(text)
    || / → [\w-]+ on [\w-]+$/.test(text)
    || /^Initial impression$/.test(text);
}

/** What the engine jots down after a talk nobody wrote about: "Chris and I
 *  keep landing on grocery prices." Not a thought of theirs. */
export function isJotting(text: string): boolean {
  return / and I keep landing on .+\.$/.test(text) || / makes a decent case on .+\.$/.test(text) || /^Nothing new from .+ came up again\.$/.test(text);
}

/* ── Who they are ───────────────────────────────────────────── */

/** "Peggy O’Brien", for a card about one person and nobody else. */
export function fullName(person: Named): string {
  return typeset(displayNames([person])[person.id].full);
}

/** Persona notes bracket a former trade; a sentence does not. */
export function workWords(occupation: string): string {
  return typeset(occupation.replace(/\s*\((formerly [^()]+)\)/i, ", $1"));
}

/** The trade in as few words as it takes, to go with a face: "Retired
 *  machinist", "Finance director", "Owner, La Finca Restaurant". */
export function tradeWords(occupation: string): string {
  // Two people at one address: their notes say whose trade is whose.
  const each = [...occupation.matchAll(/([^(),][^()]*?)\s*\([A-Z][a-z]+\)/g)].map((m) => brief(m[1].trim()));
  if (each.length > 1) return typeset(list(each.map((t, i) => (i > 0 && /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t))));
  return typeset(brief(occupation.replace(/^Retired \(formerly ([^()]+)\)/i, "Retired $1")));
}

function brief(trade: string): string {
  const [plain] = trade.replace(/\s*\([^()]*\)/g, "").split(/;|\s(?:at|on|in|for|of)\s/);
  const [first, ...rest] = plain.split(", ");
  return rest.length === 0 || first.includes(" ") ? first : plain;
}

export interface Concern {
  /** "Healthcare costs" */
  what: string;
  /** "No employer insurance, ACA marketplace" */
  why: string | null;
}

/** Persona notes put the reason in brackets; the page sets it in a second voice. */
export function concern(text: string): Concern {
  const m = /^([^(]+?)\s*\(([^)]+)\)\s*(.*)$/.exec(text.trim());
  const what = (m ? [m[1], m[3]].filter(Boolean).join(" ") : text.trim()).replace(/[.\s]+$/, "");
  return { what: typeset(capital(what)), why: m ? typeset(capital(m[2])) : null };
}

export function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${count(n)} times`;
}
