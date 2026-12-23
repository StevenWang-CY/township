import type { AgentState } from "../types/messages";

function normalize(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase();
}

/** Accent-insensitive, all-words search across the visible resident identity. */
export function matchesResident(agent: AgentState, query: string): boolean {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const identity = normalize(`${agent.name} ${agent.occupation}`);
  return words.every((word) => identity.includes(word));
}
