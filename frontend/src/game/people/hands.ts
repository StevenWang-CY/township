/**
 * hands — what the hands say while the mouth is talking.
 *
 * People talk in phrases, and their hands keep time with the phrases, not
 * with the syllables: a hand to the chest on "me", an open palm held out on
 * "you", palms up on a question, a flat little cut on "no". This reads a line
 * the way its speaker would and gives every phrase a shape. The same person
 * always says the same line the same way. Pure module.
 */
import { fnv1a } from "../../lib/hash.ts";

/** In the order the painter keeps them (poses.ts, `talk`). */
export const HANDS = ["open", "beat", "both", "cut", "chest", "offer", "palms", "rest"] as const;
export type Hands = typeof HANDS[number];

export interface Phrase {
  /** Share of the line already said when it begins, 0..1. */
  at: number;
  hands: Hands;
}

/** Shorter than this is part of what came before it; longer is two breaths. */
const SHORT = 9;
const LONG = 34;

const NO = /\b(?:no|not|never|nobody|nothing|none|neither|nor|without|stop|enough|\w+n['’]t|cannot|nada|nunca|nadie)\b/i;
const NUMBER = /[$€]|\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|billion|percent|half|twice|dollars?)\b/i;
const YOU = /\b(?:you|your|yours|ustedes|usted|tu|tú|te)\b/i;
const ME = /\b(?:I|I['’]\w+|me|my|mine|myself|yo|mi|mis)\b/;
const US = /\b(?:we|us|our|ours|everybody|everyone|all of|together|nosotros)\b/i;
/** What hands do when the words do not say: up, down, up, and away. */
const PLAIN: readonly Hands[] = ["open", "beat", "both", "beat", "open", "rest"];

/** The line in breaths: at the punctuation, and in the middle of a long run. */
function breaths(line: string): Array<{ from: number; text: string }> {
  const out: Array<{ from: number; text: string }> = [];
  for (const m of line.matchAll(/[^,.;:!?…—–]+[,.;:!?…—–"”’)\s]*/g)) {
    const last = out[out.length - 1];
    if (last && (m[0].trim().length < SHORT || last.text.trim().length < SHORT) && last.text.length + m[0].length <= LONG) last.text += m[0];
    else out.push({ from: m.index, text: m[0] });
  }
  return out.flatMap(({ from, text }) => {
    const parts: Array<{ from: number; text: string }> = [];
    let rest = text;
    let at = from;
    while (rest.trim().length > LONG) {
      const cut = rest.lastIndexOf(" ", Math.min(LONG - 6, Math.ceil(rest.length / 2) + 4));
      if (cut < SHORT) break;
      parts.push({ from: at, text: rest.slice(0, cut + 1) });
      rest = rest.slice(cut + 1);
      at += cut + 1;
    }
    return [...parts, { from: at, text: rest }];
  });
}

function shapeOf(text: string, before: Hands | null, turn: number): Hands {
  const wants: Hands[] = [];
  if (/\?["”’)\s]*$/.test(text)) wants.push("palms");
  if (NO.test(text)) wants.push("cut");
  if (YOU.test(text)) wants.push("offer");
  if (ME.test(text)) wants.push("chest");
  if (NUMBER.test(text)) wants.push("open");
  if (US.test(text)) wants.push("both");
  // The same gesture twice running is a tic, not a gesture.
  const said = wants.find((h) => h !== before);
  if (said) return said;
  const plain = PLAIN[turn % PLAIN.length];
  return plain === before ? PLAIN[(turn + 1) % PLAIN.length] : plain;
}

/** What `who` does with their hands through one line. */
export function gesticulate(line: string, who: string): Phrase[] {
  const length = Math.max(1, line.length);
  const lead = fnv1a(`hands|${who}|${line}`);
  let before: Hands | null = null;
  return breaths(line).map(({ from, text }, i) => {
    const hands = shapeOf(text, before, lead + i);
    before = hands;
    return { at: from / length, hands };
  });
}

/** The shape at this point in a line. */
export function handsAt(phrases: readonly Phrase[], said: number): Hands {
  let now: Hands = "rest";
  for (const p of phrases) if (p.at <= said) now = p.hands;
  return now;
}
