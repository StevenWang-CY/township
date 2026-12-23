/** journalPages — which day it was, and which words to keep. Pure module. */
import { cutLine } from "../../lib/story/cut";
import type { JournalEntry } from "../../types/messages";
import { withoutGestures } from "./SpeechText";
import { finished } from "./words";

const QUOTE_MAX = 210;

export function dayOf(iso: string, now: Date): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "Some time ago";
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(then)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return then.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(then.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

export function timeOf(iso: string): string | null {
  const then = new Date(iso);
  return Number.isNaN(then.getTime()) ? null : then.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

const quote = (text: string, topic: string) => {
  const cut = cutLine(finished(withoutGestures(text)).text, { topic, max: QUOTE_MAX });
  return cut && { text: cut.pages.join(" "), score: cut.score };
};

/** The one turn of a talk that says most: what you put to them, and the part
 *  of their answer that answers it. */
export function worthKeeping(transcript: JournalEntry["transcript"]): { yours: string | null; theirs: string | null } | null {
  let best: { yours: string | null; theirs: string; score: number } | null = null;
  transcript.forEach((line, i) => {
    if (line.role !== "agent") return;
    const before = transcript[i - 1];
    const asked = before?.role === "user" ? before.content : "";
    const theirs = quote(line.content, asked);
    if (!theirs || (best && theirs.score <= best.score)) return;
    best = { yours: asked ? quote(asked, "")?.text ?? null : null, theirs: theirs.text, score: theirs.score };
  });
  if (best) return best;
  const only = transcript.find((l) => l.role === "user");
  return only ? { yours: quote(only.content, "")?.text ?? null, theirs: null } : null;
}
