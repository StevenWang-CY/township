/**
 * words — small manners of phrasing for the atlas.
 *
 * Scenario packages are typed on ordinary keyboards; the page is set like a
 * book. Nothing here changes what a sentence says. Pure module.
 */
import { inSentence } from "../../lib/calendar";
import { typeset } from "../../lib/story/cut";
import { list } from "../../lib/story/words";
import type { Conversation } from "../../types/messages";

export interface Asked {
  /** What you need to know first, when the question opens with it. */
  before: string;
  /** The question itself: set large. */
  ask: string;
  /** The choices, when the question ends by listing them. */
  choices: string;
}

/**
 * A scenario's question, in the parts a title page would set differently:
 * "Millbrook has a surplus. | What should it fund?" and "Who should represent
 * the district | — A, B, or C?" Joined back together they are the original.
 */
export function askedPlainly(question: string): Asked {
  const text = typeset(question.trim());
  // A sentence ends in a small letter: "Alan B. Bond" is one name, not two.
  const sentence = /^(.*[a-z0-9)][.!])\s+([A-Z][^.!?]*\?)$/.exec(text);
  const before = sentence ? sentence[1] : "";
  const rest = sentence ? sentence[2] : text;
  const dash = rest.search(/\s\u2014\s/);
  return dash > 0
    ? { before, ask: rest.slice(0, dash), choices: rest.slice(dash + 1) }
    : { before, ask: rest, choices: "" };
}

/** The question without the list of choices at its end, for a page that shows
 *  those in their own colours: "Who should represent the district?" */
export function plainly(question: string): string {
  const { before, ask, choices } = askedPlainly(question);
  return [before, choices ? `${ask}?` : ask].filter(Boolean).join(" ");
}

/** An option as the question words it, "Analilia Mejia (D)", or by its own
 *  name when the question does not mention it. Everywhere else it goes by its
 *  label, so a name that does not contain that says it too: "Fix It First
 *  (Roads & Bridge)". */
export function choiceWords(name: string, label: string, choices: string): string {
  const own = typeset(name);
  const said = choices.split(/,\s*(?:or\s+)?|\s+or\s+/).find((part) => part.includes(own));
  if (said) return said.replace(/^[\s\u2014]+/, "").replace(/[\s?.]+$/, "");
  return own.includes(typeset(label)) ? own : `${own} (${typeset(label)})`;
}

/** Two lines of small lettering. */
const SUBJECT = 58;
const JOINT = /(?:,|\s(?:and|or|but|as|in|on|without|when|if|that|which|because|while|despite))\s/g;

/** What people are talking about, whole wherever it fits. Only the longest
 *  subjects give up their last clause, and never the middle of one. */
export function subject(topic: string): string {
  const whole = typeset(topic.replace(/\s*\([^)]*\)/g, "").split(/\s[\u2014\u2013]\s/)[0].trim().replace(/[,;:]+$/, ""));
  if (whole.length <= SUBJECT) return whole;
  const joint = [...whole.matchAll(JOINT)].map((m) => m.index).filter((i) => i > 12 && i <= SUBJECT).pop();
  return joint === undefined ? whole : whole.slice(0, joint);
}

/** What a talk was about, as somebody would say it afterwards. The newer records
 *  name a talk after the argument it turned on ("A rubber stamp?"). That heads a
 *  page and does not go in a sentence, where the talk was about the issue. */
export function aboutWhat({ topic, matter, why }: Pick<Conversation, "topic" | "matter" | "why">): string {
  return matter ? inSentence(typeset(matter.issue_label)) : why ? "" : subject(topic);
}

/** What of a premise still holds after the first day. It is written for the
 *  title page; "twenty days to decide" is only true once, and who has made up
 *  their mind is what the rest of the recording is about. */
export function stillTrue(premise: string): string {
  const sentences = premise.match(/[^.!?]+[.!?]+[\u201d\u2019"']*\s*/g) ?? [premise];
  return sentences.filter((s) => !/\b(?:days?|weeks?)\b.*\bto decide\b|\bmade up their minds\b/i.test(s)).join("").trim();
}

/** "Carlos and Tom"; and when one of them is a couple, "Rosa with Carmen and
 *  Alejandro", so nobody is parted from the person they came with. */
export function together(names: readonly string[]): string {
  if (!names.some((n) => n.includes(" and ")) || names.length < 2) return list(names);
  const ones = names.filter((n) => !n.includes(" and "));
  const couples = names.filter((n) => n.includes(" and "));
  return ones.length > 0 ? `${list(ones)} with ${couples.join(" and ")}` : couples.join(" with ");
}

export { shortTownName } from "../../lib/story/words";
