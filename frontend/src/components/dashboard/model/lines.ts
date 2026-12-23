/**
 * lines — where a line may not end.
 *
 * The words are settled before they get here. This only ties a few of them
 * together, so that a dash stays with what it follows, a date with its month,
 * a count with what it counts, and nothing ends on one word by itself. The
 * browser balances what it can; these are the breaks a compositor would never
 * make at any width. Pure module.
 */
import type { Part } from "./prose";

/** A space that holds. */
const TIE = "\u00a0";
/** Holds two characters together and takes no room. */
const JOIN = "\u2060";

const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec";
const COUNT = "\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten";

const TIES: ReadonlyArray<[RegExp, string]> = [
  // A dash belongs to the line it ends, never to the one it would begin.
  [/ (?=[—–] )/g, TIE],
  // "Mejia 46, Hathaway 17 and Bond 1."
  [/\b([A-Z][\w’]+) (?=\d+(?:[.,;]| and ))/g, `$1${TIE}`],
  // "April 16", "day 3", "Route 9".
  [new RegExp(`\\b(${MONTH}|[Dd]ay|Route|Option|Engine) (?=\\d)`, "g"), `$1${TIE}`],
  // "3 for Roads & Bridge", "20 days", "14 indifferent".
  [/\b(\d[\d,]*) (?=(?:for|undecided|angry|anxious|hopeful|confused|indifferent|days?|times|years|people|neighbors)\b)/g, `$1${TIE}`],
  // "22 favor", "one favors"
  [new RegExp(`\\b(${COUNT}) (?=favor)`, "g"), `$1${TIE}`],
  // "64 of the 84"
  [/(\S) of the (?=\d)/g, `$1${TIE}of${TIE}the${TIE}`],
  // "Rabbi Goldstein", "Mr. Corbin", "St. Mary’s", "La Finca".
  [/\b(Rabbi|Father|Mr\.|Mrs\.|Ms\.|Dr\.|St\.|La|El) (?=[A-Z])/g, `$1${TIE}`],
  // "Roads & Bridge".
  [/ & /g, `${TIE}&${TIE}`],
  // "Analilia Mejia (D)", "Alan B. Bond", but not "so would I. The".
  [/ (?=\([A-Z]\))/g, TIE],
  [/\b([A-HJ-Z]\.) (?=[A-Z][a-z])/g, `$1${TIE}`],
  // "NJ-11", "$400-800", "Sixty-four".
  [/([\w$])-(?=[$\d])/g, `$1-${JOIN}`],
  [/\b((?:twen|thir|for|fif|six|seven|eigh|nine)ty)-(?=[a-z])/gi, `$1-${JOIN}`],
];

/** The same words, with the spaces that hold in place. */
export function held(text: string): string {
  return TIES.reduce((t, [at, tie]) => t.replace(at, tie), text);
}

/** Longer than this, a name may want two lines after all. */
const LONG_NAME = 20;

/** A name, kept on one line. A couple's may still be parted from its surname,
 *  where the column is too narrow for all of it. */
export function inOne(name: string): string {
  const last = name.length > LONG_NAME ? name.lastIndexOf(" ") : -1;
  return name.replace(/ /g, (space, at: number) => (at === last ? space : TIE));
}

/** A sentence that mentions people, with each of their names kept on one line. */
export function named(text: string, names: readonly string[]): string {
  return names.filter((n) => n.includes(" ")).reduce((t, n) => t.split(n).join(inOne(n)), text);
}

/** Fewer letters than this look lost on a line of their own: in a margin, and
 *  across a page. */
const COMPANY = 9;
export const ACROSS = 16;
/** More than this, tied together, would leave a hole in the line above. */
const MOST = 26;

/** Where the last words of a passage begin: at least two, that go to the last
 *  line together. */
export function lastWords(text: string, least = COMPANY): number {
  // What stands before the passage is not part of it.
  const start = text.length - text.trimStart().length;
  let from = text.length;
  while (text.length - from < least || !/[ \u00a0]/.test(text.slice(from))) {
    const space = text.lastIndexOf(" ", from - 2);
    if (space < start) return start;
    if (from < text.length && text.length - space - 1 > MOST) break;
    from = space + 1;
  }
  return from;
}

/** A whole passage: its spaces held, and its last words kept together, at their
 *  hyphens as well. */
export function settled(text: string, least = COMPANY): string {
  const whole = held(text);
  const end = whole.trimEnd().length;
  const from = lastWords(whole.slice(0, end), least);
  return whole.slice(0, from) + whole.slice(from, end).replace(/ /g, TIE).replace(/-(?=\w)/g, `-${JOIN}`) + whole.slice(end);
}

/** A headline and the mark that follows it in a sentence. The mark goes inside
 *  the quotation marks, and a question keeps its own. */
export function marked(headline: string, mark: string): string {
  return !mark || /[?!…]$/.test(headline) ? headline : headline.replace(/\.$/, "") + mark;
}

/** A part of a sentence as it is set: an answer may bring its count along, and
 *  the mark after it. */
export type Piece = Exclude<Part, { answer: string }> | { answer: string; count?: string; mark?: string };

const COUNTED = new RegExp(`(?:^|\\s)((?:and )?(?:${COUNT}) for )$`);

/** A sentence, part by part, ready for the page. "17 for Hathaway," is one
 *  thing to read, so it is one thing to set, and so is "and one for Bond". */
export function pieces(parts: readonly Part[]): Piece[] {
  const out: Piece[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (typeof p === "string" && typeof last === "string") out[out.length - 1] = last + p;
    else out.push(p);
  }
  out.forEach((p, i) => {
    const before = out[i - 1];
    if (typeof p === "string" || !("answer" in p) || typeof before !== "string") return;
    const count = COUNTED.exec(before)?.[1];
    if (!count) return;
    const after = out[i + 1];
    const mark = typeof after === "string" ? /^[.,;:]/.exec(after)?.[0] : undefined;
    out[i - 1] = before.slice(0, -count.length);
    out[i] = { ...p, count: `${count.trimEnd().replace(/ /g, TIE)} `, mark };
    if (mark) out[i + 1] = (after as string).slice(mark.length);
  });
  return out.map((p, i) => (typeof p !== "string" ? p : i === out.length - 1 ? settled(p, ACROSS) : held(p)));
}
