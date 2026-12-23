/**
 * knit — how words sit on the town's pages.
 *
 * The ledger's `held` keeps a dash with what it follows, and a date or a price
 * in one piece. A town has a few more things that come in two words, a first
 * quotation mark that belongs in the margin, and slips of paper that should be
 * no wider than what is written on them. A space becomes one that holds and a
 * hyphen is held to what follows it; the words are never touched.
 */
import { held, inOne, settled } from "../dashboard/model/lines";

/** A space that holds. */
const TIE = "\u00a0";

const ONE_THING: readonly RegExp[] = [
  // Roads & Bridge
  / (?=& )|(?<= &|\u00a0&) /g,
  // Main Street, Chestnut Row, Title I
  /(?<=[A-ZÀ-Þ][\w’]+) (?=(?:Street|Row|Avenue|Ave)\b)|(?<=\bTitle) (?=[IVX]+\b)/g,
  // $2 million, 8 tons, Company No. 2
  /(?<=\d) (?=(?:million|billion|percent|tons?)\b)|(?<=\bNo\.) (?=\d)/g,
  // Rabbi Goldstein, St. Mary’s, La Finca
  /(?<=(?:^|[\s“‘(])(?:Rabbi|Doña|Dr\.|Mrs?\.|Ms\.|St\.|La|El)) (?=[A-ZÀ-Þ])/g,
];

/** "phase-in", "catch-up": what is left after the hyphen is no word at all. */
const STUB = /(?<=[a-z])-(?=(?:in|up|on|off|out|to|of|by)\b)/gi;
/** Holds a word to its hyphen, and takes no room. */
const JOINT = "-\u2060";

export function knit(text: string): string {
  return ONE_THING.reduce((t, gap) => t.replace(gap, TIE), held(text)).replace(STUB, JOINT);
}

/** The same for a heading, which does not leave a small word hanging at the end
 *  of a line: "Gordon had asked her the" and then "sharpest question". */
export function heading(text: string): string {
  return knit(text).replace(/(?<=(?:^|[\s“‘(])(?:an?|the|and|of|to|in|on|at|for|by)) (?=\S)/gi, TIE);
}

/** The same for something to read, which does not end on a word or two alone. */
export function passage(text: string): string {
  return settled(knit(text));
}

/** The same for a label of a few words, where "part-" at the end of a line and
 *  "time" on the next would read as two of them. */
export function label(text: string): string {
  return knit(text).replace(/(?<=[a-z])-(?=[a-z])/gi, JOINT);
}

/** A person's name, on one line. Where a couple's does not fit, it parts after
 *  the "and": "Carmen and" over "Alejandro Vargas". */
export function whole(name: string): string {
  const couple = /^(.+ (?:and|&)) (.+)$/.exec(name);
  return couple ? couple.slice(1).map((half) => half.replace(/ /g, TIE)).join(" ") : inOne(name);
}

/** For a passage that opens with a quotation mark: its first word starts where
 *  the lines under it do. Goes at the end of a class name. */
export function hung(text: string): string {
  return text.startsWith("“") ? " hung" : "";
}

/** Where the words in an element begin and end, all its lines together. */
function span(el: HTMLElement): { left: number; right: number } | null {
  const range = document.createRange();
  const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = Infinity;
  let right = -Infinity;
  while (text.nextNode()) {
    range.selectNodeContents(text.currentNode);
    const box = range.getBoundingClientRect();
    if (box.width === 0) continue;
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  return left < right ? { left, right } : null;
}

/** How far its longest line runs from the left edge of an element. */
export function reach(el: HTMLElement): number {
  const words = span(el);
  return words ? words.right - el.getBoundingClientRect().left : 0;
}

/** Cuts a slip of paper to its words. Two lines of one length are broken well
 *  short of the edge, and leave the slip as wide as it was allowed to be. */
export function cutToFit(slip: HTMLElement | null): void {
  // Until the typeface has come there is nothing to measure.
  if (!slip || document.fonts.status === "loading") return;
  slip.style.width = "";
  const words = span(slip);
  if (!words) return;
  const { paddingLeft, paddingRight } = getComputedStyle(slip);
  const width = Math.ceil(words.right - words.left + parseFloat(paddingLeft) + parseFloat(paddingRight)) + 1;
  if (width < slip.offsetWidth) slip.style.width = `${width}px`;
}
