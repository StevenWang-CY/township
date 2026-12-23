/**
 * names — what a neighbor would call someone.
 *
 * The record knows people as `Margaret "Peggy" O'Brien` and `Carmen &
 * Alejandro Vargas`. In town they are Peggy, and Carmen and Alejandro. Two
 * people who share a first name get whatever tells them apart, but only where
 * they could be confused: neighbors in the same town, or the written residents
 * who travel between them.
 */

export interface DisplayName {
  /** "Peggy", "Rabbi Goldstein", "Carmen and Alejandro", "Chris A." */
  short: string;
  /** "Peggy O'Brien", "Carmen and Alejandro Vargas" */
  full: string;
  /** Two people: they were, not was. */
  plural: boolean;
}

export interface Named {
  id: string;
  name: string;
  town: string;
  home_town?: string;
  tier?: "voice" | "neighbor";
}

const TITLES = new Set([
  "rabbi", "father", "rev", "reverend", "pastor", "sister", "brother", "imam", "dr", "doctor", "prof", "professor",
  "judge", "mayor", "captain", "colonel", "sergeant", "officer", "chief", "coach", "mr", "mrs", "ms", "mx", "don", "doña",
]);
const isTitle = (word: string) => TITLES.has(word.toLowerCase().replace(/\.$/, ""));

interface Parsed { title: string; first: string; last: string; plural: boolean; plain: string }

function parse(name: string): Parsed {
  // A nickname in quotes is the name people use; the formal one steps aside.
  const nick = /^(.*?)\s*["“”']([^"“”]+)["“”']\s+(.*)$/.exec(name.trim());
  const plain = nick ? `${nick[2]} ${nick[3]}`.trim() : name.trim();
  const couple = /^(.+?)\s*(?:&|\band\b)\s*(.+)$/i.exec(plain);
  if (couple) {
    const second = couple[2].split(/\s+/);
    const last = second.length > 1 ? second.slice(1).join(" ") : "";
    const firsts = `${couple[1].trim()} and ${second[0]}`;
    return { title: "", first: firsts, last, plural: true, plain: last ? `${firsts} ${last}` : firsts };
  }
  const words = plain.split(/\s+/);
  const title = words.length > 1 && isTitle(words[0]) ? words.shift() ?? "" : "";
  return { title, first: words[0] ?? plain, last: words.slice(1).join(" "), plural: false, plain };
}

/** As much of a surname as tells it from the others: "A." beside Brooks,
 *  "Al." beside Abbott, the whole of it when nothing shorter will do. */
function initialOf(last: string, others: string[]): string {
  const letters = [...last];
  for (let n = 1; n < letters.length; n++) {
    const start = letters.slice(0, n).join("");
    if (others.every((o) => !o.startsWith(start))) return `${start}.`;
  }
  return last;
}

export function displayNames(roster: readonly Named[]): Record<string, DisplayName> {
  const rows = roster.map((a) => {
    const p = parse(a.name);
    // People with a title are known by it: Rabbi Goldstein, not Rabbi or Daniel.
    const base = p.title ? `${p.title} ${p.last || p.first}` : p.first;
    return { id: a.id, town: a.home_town ?? a.town, voice: a.tier !== "neighbor", p, base };
  });
  const out: Record<string, DisplayName> = {};
  for (const row of rows) {
    const rivals = rows.filter((o) => o !== row && o.base === row.base && (o.town === row.town || (o.voice && row.voice)));
    let short = row.base;
    // Someone written for the scenario keeps the plain name; a generated
    // neighbor who shares it is the one who gets told apart.
    if (rivals.some((o) => o.voice || !row.voice) && row.p.last) {
      const others = rivals.map((o) => o.p.last);
      const letter = initialOf(row.p.last, others);
      // More than two letters of a surname reads like a typo. Say all of it.
      short = `${row.base} ${letter.length > 3 ? row.p.last : letter}`;
    }
    out[row.id] = { short, full: row.p.plain, plural: row.p.plural };
  }
  return out;
}
