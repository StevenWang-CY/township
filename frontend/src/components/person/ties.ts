/**
 * ties — how residents know each other.
 *
 * A persona's own list of people, each with one word for what they are to
 * each other. The words are the package's; some of them run both ways
 * ("mentor" is written on both sides of a mentorship), so they are said here
 * in a way that is true from either end. Pure module.
 */
import type { AgentState } from "../../types/messages";

export interface Tie {
  id: string;
  /** As the package writes it: "friend", "sparring partner", "pew-mate". */
  kind: string;
}

/** Relationships are keyed by id, or in older packages by the person's name. */
export function tiesOf(agent: AgentState, people: Record<string, AgentState>): Tie[] {
  const byName = new Map(Object.values(people).map((p) => [p.name, p.id]));
  return Object.entries(agent.relationships ?? {})
    .map(([key, kind]) => ({ id: people[key] ? key : byName.get(key) ?? "", kind: kind.trim().toLowerCase() }))
    .filter((t) => t.id && t.id !== agent.id);
}

const SAID: Record<string, string> = {
  regular: "a familiar face",
  family: "family",
  protege: "a protégé",
  mentor: "a mentoring friendship",
  customer: "known through business",
};

/** "a friend", "an old friend", "a sparring partner" */
export function tieWords(kind: string): string {
  if (SAID[kind]) return SAID[kind];
  const plain = kind.replace(/-(?=[a-z]{5,})/g, " ").replace(/_/g, " ");
  return `${/^[aeiou]/.test(plain) ? "an" : "a"} ${plain}`;
}

/** Whom a stranger would ask about first. */
const NEAREST = [
  "family", "old friend", "friend", "surrogate-granddaughter", "sparring partner", "protege", "mentor", "elder", "ally",
  "pew-mate", "colleague", "neighbor", "acquaintance", "customer",
];
const nearness = (kind: string): number => {
  const at = NEAREST.indexOf(kind);
  return at < 0 ? NEAREST.length : at;
};

export function closest(ties: readonly Tie[]): Tie | null {
  return ties.reduce<Tie | null>((best, t) => (!best || nearness(t.kind) < nearness(best.kind) ? t : best), null);
}
