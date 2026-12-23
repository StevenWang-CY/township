/**
 * SpeechText — recorded words, set to be read.
 *
 * Whatever is theirs, said or thought, stands in quotation marks; whatever is
 * not in marks is the narrator's. Residents gesture in asterisks, *(shakes
 * head slowly)*, and lean on a word the same way: *both*. Gestures become a
 * quiet aside; emphasis stays emphasis. Everything else is exactly what was
 * said.
 */
import { Fragment, type ReactNode } from "react";
import { LEFT_OUT, quoted } from "../../lib/story/cut";
import { passage } from "../town/knit";
import { finished } from "./words";

const MARKED = /\*([^*\n]+?)\*|\[…\]/g;

/** "(laughs quietly)" and "nods slowly" are seen, not said. */
function isGesture(inside: string): boolean {
  return inside.startsWith("(") || /^[a-z]+s\s+\w/.test(inside);
}

export function spoken(said: string): ReactNode {
  const text = passage(said);
  const parts: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(MARKED)) {
    if (m.index > from) parts.push(text.slice(from, m.index));
    const inside = (m[1] ?? "").trim();
    parts.push(m[0] === LEFT_OUT
      ? <span key={m.index} className="left-out" role="img" aria-label="words left out">{LEFT_OUT}</span>
      : isGesture(inside)
      ? <span key={m.index} className="said-gesture">{inside.replace(/^\(|\)$/g, "")}</span>
      : <em key={m.index}>{inside}</em>);
    from = m.index + m[0].length;
  }
  parts.push(text.slice(from));
  return parts.length === 1 ? text : parts.map((p, i) => <Fragment key={i}>{p}</Fragment>);
}

/** Speech only, for anything that reads aloud. */
export function withoutGestures(text: string): string {
  return text
    .replace(MARKED, (_, inside?: string) => (!inside || isGesture(inside.trim()) ? "" : inside))
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** What the marks stand for: said once, under any passage that has one. */
export function LeftOutNote({ texts }: { texts: readonly (string | null | undefined)[] }) {
  if (!texts.some((t) => t?.includes(LEFT_OUT))) return null;
  return <p className="left-out-note">{LEFT_OUT} marks words left out, because they made a claim about a real person that we could not confirm.</p>;
}

export default function SpeechText({ text }: { text: string }) {
  const said = finished(text).text;
  // Where all of it was left out there is nobody's word to put marks round.
  return <>{spoken(said.trim() === LEFT_OUT ? said : quoted(said))}</>;
}
