/**
 * talk — what people talked about, in their own words.
 *
 * Every conversation has a subject written the way its people would put it
 * ("the paperwork that never ends"). When the scenario names its issues, the
 * subjects gather under them: under the issue the engine wrote down, or in an
 * older record by the keywords it used. Otherwise each subject stands for
 * itself. Pure module.
 */
import type { Conversation } from "../../../types/messages";
import type { MindChange } from "../../../lib/selectors";

export interface Issue { id: string; label: string; keywords: string[] }

export interface Subject {
  id: string;
  label: string;
  talks: number;
  /** How people put it, most often first. */
  phrases: string[];
  /** Whoever brought it up the most, and how many of the talks were theirs. */
  loudest: { id: string; talks: number } | null;
  /** Residents who changed their minds over it. */
  moved: string[];
}

/** The issue a free-text subject belongs to: the one with the most letters of
 *  keyword in it, exactly as the engine decides. */
export function issueOf(text: string, issues: readonly Issue[]): string | null {
  const low = text.toLowerCase();
  let best: { id: string; score: number } | null = null;
  for (const issue of issues) {
    let score = 0;
    for (const k of issue.keywords) if (low.includes(k.toLowerCase())) score += k.length;
    if (score > 0 && (!best || score > best.score)) best = { id: issue.id, score };
  }
  return best?.id ?? null;
}

/** "healthcare costs (no employer insurance)" → "healthcare costs". */
function phrase(topic: string): string {
  return topic.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

function ranked(counts: Map<string, number>): Array<[string, number]> {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const OTHER = "other";

export function subjectsOf(talks: readonly Conversation[], changes: readonly MindChange[], issues: readonly Issue[], most = 8): Subject[] {
  const label = new Map(issues.map((i) => [i.id, i.label]));
  const place = new Map<string, string>();
  const keyOf = ({ topic, matter }: Conversation) => {
    // "Twenty-five dollars an hour" has no keyword in it, and is about wages.
    if (matter && label.has(matter.issue)) return matter.issue;
    const said = phrase(topic);
    let key = place.get(said);
    if (key === undefined) {
      key = issues.length > 0 ? issueOf(said, issues) ?? OTHER : said.toLowerCase();
      place.set(said, key);
    }
    return key;
  };
  const rows = new Map<string, { talks: number; phrases: Map<string, number>; people: Map<string, number>; moved: Set<string> }>();
  const row = (key: string) => {
    let r = rows.get(key);
    if (!r) rows.set(key, r = { talks: 0, phrases: new Map(), people: new Map(), moved: new Set() });
    return r;
  };
  for (const t of talks) {
    if (!t.topic) continue;
    const r = row(keyOf(t));
    r.talks++;
    const said = phrase(t.topic);
    r.phrases.set(said, (r.phrases.get(said) ?? 0) + 1);
    for (const p of t.participants) r.people.set(p, (r.people.get(p) ?? 0) + 1);
  }
  if (issues.length > 0) {
    for (const c of changes) {
      // What they cite says it best; the talk's own subject is the fallback.
      const cause = c.causes.find((k) => k.way !== "against");
      const key = cause && (cause.argued?.issue && label.has(cause.argued.issue) ? cause.argued.issue
        : issueOf(`${cause.note} ${cause.headline ?? ""}`, issues));
      if (key && rows.has(key)) rows.get(key)?.moved.add(c.agentId);
    }
  }
  const all = [...rows].map(([key, r]): Subject => {
    const loudest = ranked(r.people)[0];
    const phrases = ranked(r.phrases).map(([p]) => p);
    return {
      id: key,
      label: label.get(key) ?? (issues.length > 0 ? "Everything else" : phrases[0]),
      talks: r.talks,
      phrases,
      loudest: loudest ? { id: loudest[0], talks: loudest[1] } : null,
      moved: [...r.moved],
    };
  }).sort((a, b) => Number(a.id === OTHER) - Number(b.id === OTHER) || b.talks - a.talks || a.label.localeCompare(b.label));
  if (all.length <= most) return all;
  // Without issues there are a hundred small subjects: keep the common ones.
  return issues.length > 0 ? all : all.slice(0, most);
}
