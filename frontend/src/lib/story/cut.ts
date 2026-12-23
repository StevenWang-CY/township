/**
 * cut — the sentence somebody would remember.
 *
 * Residents say about five hundred characters at a time. On stage they get
 * one or two short pages, so this picks the part worth hearing: whole
 * sentences or clauses, word for word, never a paraphrase. The rail keeps the
 * rest. It is quick and needs nothing but the text, so live runs use it too.
 */
import { PAGE_MAX } from "./pace.ts";

export type Gesture = "nod" | "shake_head" | "shrug" | "laugh" | "point";

export interface Plain {
  /** What was said, set in real punctuation, stage directions removed. */
  text: string;
  gesture?: Gesture;
  /** The recording broke off here; the last words are not a sentence. */
  clipped: boolean;
}

export interface CutHints {
  /** What the talk is about. */
  topic?: string;
  /** What the listener later said moved them; picks the line that did it. */
  note?: string;
  /** Names of options. A sentence about a neighbor beats one about a name on
   *  the ballot. */
  options?: readonly string[];
  /** Lines already heard; near-repeats are passed over. */
  heard?: readonly string[];
  /** Longest cut, in characters (two pages by default). */
  max?: number;
  /** First and last turn of the talk. */
  opens?: boolean;
  closes?: boolean;
}

export interface CutLine {
  pages: string[];
  trimmed: boolean;
  gesture?: Gesture;
  /** How strongly this answers the hints; compares the lines of one talk. */
  score: number;
}

/* ── Cleaning ─────────────────────────────────────────────── */

const DIRECTIONS: Array<[RegExp, Gesture]> = [
  [/laugh|chuckl|smil|grin/i, "laugh"],
  [/shak\w* (?:\w+ )?head/i, "shake_head"],
  [/nod/i, "nod"],
  [/shrug/i, "shrug"],
  [/point/i, "point"],
];

/** Curly quotes, one ellipsis character, a dash for a hyphen on its own; the
 *  words stay as they are. */
export function typeset(text: string): string {
  return text
    .replace(/\.\.\./g, "…")
    .replace(/ --? /g, " — ")
    .replace(/(^|[\s([{—–/“‘-])"/g, "$1“")
    .replace(/"/g, "”")
    // A leading apostrophe stands for missing letters far more often than it
    // opens a quotation: 'cause, 'em, '85.
    .replace(/(^|[\s([{—–/“-])'(?=(?:cause|em|til|tis|twas|bout|round|nother|n)\b|\d)/gi, "$1’")
    .replace(/(^|[\s([{—–/“-])'/g, "$1‘")
    .replace(/'/g, "’");
}

/** Set as speech: double marks outside, single for whatever it quotes. */
export function quoted(text: string): string { return `“${inner(text.trim())}”`; }

/** The same without its own marks, for a page of something longer. */
export function inner(text: string): string { return typeset(text).replace(/“/g, "‘").replace(/”/g, "’"); }

/** Undo `typeset`, to compare a quote with the recording. */
function untypeset(text: string): string {
  return text.replace(/[“”]/g, "\"").replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/—/g, "--").replace(/ - /g, " -- ");
}

export function plain(raw: string): Plain {
  let gesture: Gesture | undefined;
  const direct = (note: string): string => {
    gesture ??= DIRECTIONS.find(([seen]) => seen.test(note))?.[1];
    return " ";
  };
  const text = raw
    // Older recordings read news reactions out like an email subject.
    .replace(/^Re: .+? [—–-] /, "")
    .replace(/\*+\(([^)]*)\)\*+/g, (_, note: string) => direct(note))
    // "[laughing]" is a direction; "[the nursing home]" stands in for a name.
    .replace(/\[(?!(?:the|an?|our|your|my|their|his|her) )([a-záéíóúñ][^\]]{0,40})\]/g, (_, note: string) => direct(note))
    // "*wipes hands on his apron*" is something done; "*still*" is a stress.
    .replace(/\*([a-z]+s(?: [^*\s]+){2,})\*/g, (_, note: string) => direct(note))
    .replace(/\*+([^*]+)\*+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const whole = /[.!?…]["'”’)]*$/.test(text) && !text.endsWith("…");
  // Without a closing mark, only a line cut at the recorder's old limit is
  // broken; people do sometimes just trail off.
  return { text: typeset(text), gesture, clipped: !whole && (text.endsWith("…") || raw.length >= 140) };
}

/* ── Sentences and clauses ────────────────────────────────── */

interface Unit { from: number; to: number; ends: boolean }

/** Where words were left out of a recording before it was published
 *  (scripts/withhold.py). Nothing on stage is ever cut across one. */
export const LEFT_OUT = "[…]";

const ABBREVIATION = /(?:^|[\s(“])(?:Mr|Mrs|Ms|Mx|Dr|St|Jr|Sr|vs|Prof|Rev|Sgt|Col|Gov|Sen|Rep|No|Ave|[A-Z]|[ap]\.m|[A-Z]\.[A-Z])\.$/;

export function sentences(text: string): Unit[] {
  const out: Unit[] = [];
  const stop = /(?:[.!?…]+[”’)]*|\[…\])(?=\s|$)/g;
  let from = 0;
  for (let m = stop.exec(text); m; m = stop.exec(text)) {
    const to = m.index + m[0].length;
    const next = text.slice(to).trimStart();
    // "St. Mary's", and a question quoted in the middle of a sentence.
    if (next && (ABBREVIATION.test(text.slice(from, m.index + 1)) || /^[a-zà-ÿ—–,;]/.test(next))) continue;
    out.push({ from, to, ends: true });
    from = text.length - next.length;
  }
  if (from < text.length) out.push({ from, to: text.length, ends: false });
  return out;
}

/** A sentence at its dashes and semicolons. */
function clauses(text: string, s: Unit): Unit[] {
  const out: Unit[] = [];
  const joint = /\s[—–]\s|;\s/g;
  joint.lastIndex = s.from;
  let from = s.from;
  for (let m = joint.exec(text); m && m.index < s.to; m = joint.exec(text)) {
    out.push({ from, to: m.index, ends: false });
    from = m.index + m[0].length;
  }
  out.push({ from, to: s.to, ends: s.ends });
  return out;
}

/* ── Words ────────────────────────────────────────────────── */

const COMMON = new Set((
  "that this with from have about their there would could should which while where when what were been they them than then into over " +
  "under after before because still just more most very much also only some such even ever your yours mine will dont cant isnt every each " +
  "other same like nobody somebody anybody people thing things really going know think want need said says tell told actually honestly look " +
  "listen mira bueno pero porque como para esta este esto cuando"
).split(" "));

export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/\$?[a-zà-ÿ0-9][a-zà-ÿ0-9,’'-]*/g) ?? []) {
    const word = raw.replace(/[’']s$/, "").replace(/[,’'-]+$/, "");
    if ((word.length >= 4 || word.startsWith("$")) && !COMMON.has(word)) out.add(word);
  }
  return out;
}

/** Shared words, counting "insure" and "insurance" as the same one. */
export function shared(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const x of a) {
    for (const y of b) {
      if (x === y || (x.length >= 5 && y.length >= 5 && x.slice(0, 5) === y.slice(0, 5))) { n++; break; }
    }
  }
  return n;
}

const NUMBER = /\$?\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirty|forty|once|dos|tres|doce|once)\b/i;
const FIRST_PERSON = /\b(?:I|I’m|I’ve|I’ll|I’d|me|my|we|us|our|yo|mi|mis|nos|nosotros)\b/;
/** The things a day is made of. Policy is easier to hear through them. */
const HOME = /\b(?:kids?|sons?|daughters?|mothers?|moms?|dads?|fathers?|wife|husband|brothers?|sisters?|babies|baby|grandkids|home|house|kitchen|table|porch|doors?|windows?|nights?|sleep|hands?|knees?|shoulder|tooth|molar|coffee|church|mass|school|homework|street|corner|doctor|pills?|rent|candle|fridge|dinosaur|train|apron|hijos?|hija|casa|café|noche|mesa|puerta|escuela|papá|mamá|corazón|miedo)\b/gi;
const JARGON = /\b(?:platforms?|campaigns?|polic(?:y|ies)|slogans?|bumper stickers?|mechanisms?|SALT|OBBBA?|CBO|WEP|GPO|M4A|HUD|CDBG|Section 8|Title I|line items?|patterns?|specifics?|transcripts?|staffers?|deregulation)\b/gi;
/** Talk about the simulation's own machinery is never quoted ("three rounds
 *  ago"). A go-round is only a go-round, and a contest has its rounds. */
export const MACHINERY = /(?:^|[^-\w])(?<!\bregional )(?:rounds?|phases?|check-ins?)\b(?! (?:of|trip|the))/i;
const GREETING = /^(?:hey|hi|hello|hola|buenas|yo|arey|arre|ay)\b.{0,60}$|^[^.!?]{0,40}(?:perfect timing|good timing|good to see|great to see|nice to see|funny (?:running|seeing|you)|qué milagro|qué bueno|que bueno|good, you’re here|sit down)|^(?:[A-ZÀ-Þ][\wà-ÿ’-]*[ ,]*){1,4}[!:]/i;
/** Agreement that only makes sense beside the line it answers. */
const ECHO = /^(?:(?:and|but|so|because|which|pero|y)\b|(?:yes|yeah|no|nah|sí|exacto|exactly|right|okay|ok)[,.!—… ]*$|(?:exacto|exactly|that’s (?:exactly )?(?:it|that|the)))/i;

/* ── Choosing ─────────────────────────────────────────────── */

interface Run extends Unit { text: string; first: boolean; score: number; closeness: number }

function balanced(text: string): boolean {
  return (text.match(/“/g)?.length ?? 0) === (text.match(/”/g)?.length ?? 0);
}

function weigh(run: Run, opts: CutHints & { topicWords: Set<string>; noteWords: Set<string>; heardWords: Array<Set<string>> }): void {
  const { text } = run;
  const words = keywords(text);
  const note = Math.min(3, shared(opts.noteWords, words));
  run.closeness = 1.6 * note;
  let s = run.closeness + Math.min(3, shared(opts.topicWords, words)) * 0.7;
  if (NUMBER.test(text)) s += 0.6;
  if (FIRST_PERSON.test(text)) s += 0.5;
  s += Math.min(3, new Set(text.match(HOME) ?? []).size) * 0.5;
  // Somebody named: a capital that no sentence put there.
  if (/[a-zà-ÿ,’] [A-ZÀ-Þ][a-zà-ÿ]{2,}/.test(text)) s += 0.3;
  if (text.includes("?")) s += opts.closes ? 0.1 : 0.4;
  if (run.first && !opts.opens) s += 0.3;

  const politics = (opts.options ?? []).filter((o) => o.length > 2 && text.includes(o)).length;
  s -= Math.min(3, politics) * 1.2 + Math.min(4, text.match(JARGON)?.length ?? 0) * 0.5;
  if (GREETING.test(text)) s -= 1.6;
  if (ECHO.test(text)) s -= opts.opens ? 2 : 0.7;
  if (text.length < 24) s -= 0.9;
  if (text.length > 120) s -= (text.length - 120) / 35;
  // It should stand on its own feet: open like a sentence and close like one.
  if (!/^[A-ZÀ-Þ0-9$¿¡“‘(]/.test(text)) s -= 2.2;
  if (!run.ends) s -= 1.1;
  if (!balanced(text)) s -= 1.5;
  for (const seen of opts.heardWords) {
    if (words.size > 2 && shared(words, seen) >= Math.max(3, words.size * 0.6)) { s -= 2; break; }
  }
  run.score = s;
}

/** The part of a line worth hearing. `null` when nothing in it can be used. */
export function cutLine(raw: string, hints: CutHints = {}): CutLine | null {
  const max = hints.max ?? PAGE_MAX * 2 - 12;
  const { text, gesture, clipped } = plain(raw);
  let all = sentences(text);
  // Half a sentence is not a quote. If it is all there is, a whole clause of
  // it may be.
  if (clipped && all.length > 0 && !all[all.length - 1].ends) {
    if (all.length > 1) all = all.slice(0, -1);
    else {
      const parts = clauses(text, all[0]);
      if (parts.length < 2) return null;
      all = [{ from: 0, to: parts[parts.length - 2].to, ends: false }];
    }
  }
  all = all.filter((s) => { const said = text.slice(s.from, s.to); return !MACHINERY.test(said) && !said.includes(LEFT_OUT); });
  if (all.length === 0) return null;
  if (!clipped && text.length <= max && all.length === sentences(text).length) {
    return { pages: finish(paginate(text), raw), trimmed: false, gesture, score: 0 };
  }

  // The note is about the listener; the names on the ballot in it are not.
  const ballot = keywords((hints.options ?? []).join(" "));
  const opts = {
    ...hints,
    topicWords: keywords(hints.topic ?? ""), noteWords: new Set([...keywords(hints.note ?? "")].filter((w) => !ballot.has(w))),
    heardWords: (hints.heard ?? []).map(keywords),
  };
  const runs: Run[] = [];
  const consider = (from: number, to: number, ends: boolean, first: boolean): void => {
    if (to - from > max || to <= from) return;
    const run: Run = { from, to, ends, first, text: text.slice(from, to), score: 0, closeness: 0 };
    weigh(run, opts);
    runs.push(run);
  };
  all.forEach((s, i) => {
    consider(s.from, s.to, s.ends, i === 0);
    const next = all[i + 1];
    // Two thoughts in a row, if they were in fact said in a row.
    if (next && text.slice(s.to, next.from).trim() === "") consider(s.from, next.to, next.ends, i === 0);
    if (s.to - s.from <= 120) return;
    const parts = clauses(text, s);
    for (let a = 0; a < parts.length; a++) {
      for (let b = a; b < parts.length; b++) {
        if (a === 0 && b === parts.length - 1) continue;
        consider(parts[a].from, parts[b].to, parts[b].ends, i === 0 && a === 0);
      }
    }
  });
  if (runs.length === 0) {
    // One very long sentence with no joints: as much as fits, to a comma.
    const s = all[0];
    const head = text.slice(s.from, s.from + max);
    const comma = Math.max(head.lastIndexOf(", "), head.lastIndexOf(" and "));
    if (comma < 40) return null;
    return { pages: finish(paginate(head.slice(0, comma)), raw), trimmed: true, gesture, score: -3 };
  }
  const best = runs.reduce((a, b) => (b.score > a.score + 1e-9 ? b : a));
  return { pages: finish(paginate(best.text), raw), trimmed: best.to - best.from < text.length, gesture, score: best.score };
}

/* ── Pages ────────────────────────────────────────────────── */

/** What it costs the reader to turn the page here. */
function turnCost(before: string, after: string): number {
  if (/[.!?…][”’)]*$/.test(before)) return 0;
  if (/[—–]$/.test(before)) return 6;
  if (/[;:]$/.test(before)) return 7;
  if (/,[”’]?$/.test(before)) return 14;
  if (/^[—–]/.test(after)) return 60;
  if (/^(?:and|but|or|because|that|when|while|if|so|than|y|o|pero|porque|que|si)\b/i.test(after)) return 26;
  if (/^(?:to|for|with|from|in|on|at|of|de|en|con|para)\b/i.test(after)) return 40;
  return 70;
}

/** Break a quote into pages of at most `max` characters, where a voice would
 *  pause, as even as the sense allows. Only spaces are lost. */
export function paginate(text: string, max = PAGE_MAX): string[] {
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];
  const stops = [0];
  for (let i = 1; i < clean.length; i++) if (clean[i] === " ") stops.push(i + 1);
  stops.push(clean.length + 1);
  const cost = new Array<number>(stops.length).fill(Infinity);
  const from = new Array<number>(stops.length).fill(0);
  cost[0] = 0;
  const ideal = clean.length / Math.ceil(clean.length / max);
  for (let b = 1; b < stops.length; b++) {
    for (let a = b - 1; a >= 0; a--) {
      const page = clean.slice(stops[a], stops[b] - 1);
      if (page.length > max) break;
      const turn = b === stops.length - 1 ? 0 : turnCost(page, clean.slice(stops[b], stops[b] + 12));
      const short = page.length < 18 ? 30 : 0;
      const total = cost[a] + 18 + turn + short + Math.abs(page.length - ideal) * 0.35;
      if (total < cost[b]) { cost[b] = total; from[b] = a; }
    }
  }
  if (!Number.isFinite(cost[stops.length - 1])) return clean.match(new RegExp(`.{1,${max}}`, "g")) ?? [clean];
  const pages: string[] = [];
  for (let b = stops.length - 1; b > 0; b = from[b]) pages.unshift(clean.slice(stops[from[b]], stops[b] - 1));
  return pages;
}

/* ── Beside the recording ─────────────────────────────────── */

/** A text stripped of its typography, for comparing. */
export const flat = (s: string): string => untypeset(s).replace(/\s+/g, " ").trim();

/** An ellipsis at the head of a page owns up to words passed over. */
export const unowned = (page: string): string => page.replace(/^(?:…|\.\.\.)\s*/, "");

/** The words alone: a cut may end a sentence early or begin one late, which
 *  changes a capital and a full stop but never a word. */
const bare = (s: string): string => flat(unowned(s)).toLowerCase().replace(/[.,;:]+(?=["')])/g, "").replace(/[.,;:!?\s-]+$/, "");

/** Is this quote in that line, word for word? */
export function isVerbatim(quote: string, raw: string): boolean {
  return bare(plain(raw).text).includes(bare(quote));
}

const ENDED = /[.!?…][”’)]*$/;
const OPENS = /^([“‘(¿¡]*)([a-zà-ÿ])/;

/** With its last mark: outside a remark, inside whatever it was quoting. */
function stopped(page: string, mark: string): string {
  const quoting = /[,;:]([”’)]+)$/.exec(page);
  return quoting ? page.slice(0, quoting.index) + mark + quoting[1] : page.replace(/[\s,;:—–]+$/, "") + mark;
}

/** Where each page stands in the line it was taken from. */
function placesOf(pages: readonly string[], source: string): Array<{ at: number; to: number } | null> {
  const lower = source.toLowerCase();
  let heard = 0;
  return pages.map((page) => {
    const words = page.toLowerCase().replace(/[.,;:!?…—–\s]+$/, "");
    const at = lower.indexOf(words, heard);
    if (at < 0) return null;
    heard = at + words.length;
    return { at, to: heard };
  });
}

/** Is a sentence here put together from both sides of words that were left out
 *  of the recording? Going on after a whole sentence is only skipping it. */
export function bridges(pages: readonly string[], raw: string): boolean {
  const source = plain(raw).text;
  const places = placesOf(pages, source);
  return places.some((here, i) => {
    const next = places[i + 1];
    if (!here || !next) return false;
    const [before, ...after] = source.slice(here.to, next.at).split(LEFT_OUT);
    return after.length > 0 && !/[.!?…]/.test(before) && !/[.!?…]/.test(after.join(""));
  });
}

/** Set a cut the way a person would write it down. Where it stops before its
 *  sentence did, it is given a full stop (or the mark the speaker used); where
 *  it comes in late, a capital. Not one word is touched. */
export function finish(pages: readonly string[], raw: string): string[] {
  const source = plain(raw).text;
  const out = [...pages];
  const places = placesOf(pages, source);
  for (let i = 0; i < out.length; i++) {
    const here = places[i];
    const next = places[i + 1];
    const last = i === out.length - 1;
    // The page after this one goes straight on, or skips to a new sentence.
    const jumps = !last && here && next ? /[\p{L}\p{N}]/u.test(source.slice(here.to, next.at)) && ENDED.test(source.slice(0, next.at).replace(/(?:\s|\[…\])+$/, "")) : false;
    if (!ENDED.test(out[i]) && (last || jumps)) {
      const said = here ? /^[”’)]*([.!?…])/.exec(source.slice(here.to))?.[1] : undefined;
      out[i] = stopped(out[i], said ?? ".");
    }
    if (i === 0 || ENDED.test(out[i - 1])) out[i] = out[i].replace(OPENS, (_, marks: string, letter: string) => marks + letter.toUpperCase());
  }
  return out;
}

/** The pages of a cut as one passage, for reading rather than hearing. Where
 *  words were passed over in the middle of a sentence, an ellipsis owns up to
 *  it. */
export function asProse(pages: readonly string[], raw: string): string {
  const source = bare(plain(raw).text);
  let out = "";
  let heard = 0;
  for (const said of pages) {
    const page = unowned(said);
    const at = source.indexOf(bare(page), heard);
    const jumped = at >= 0 && /[\p{L}\p{N}]|\[\.\.\.\]/u.test(source.slice(heard, at));
    out = !out ? page : jumped && !ENDED.test(out) ? `${out.replace(/[\s,;:—–.…]+$/, "")}… ${page}` : `${out} ${page}`;
    if (at >= 0) heard = at + bare(page).length;
  }
  return out;
}
