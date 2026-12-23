/**
 * programme — what a part of the day is for, in plain words.
 *
 * The plan names phases ("converse", "opinion") because it is written for
 * the engine. People get "Talk over lunch". Pure module.
 */
import { normalizePhase } from "../../lib/election";
import { typeset } from "../../lib/story/cut";
import type { RunPlanEntry } from "../../types/messages";

type Part = "early" | "morning" | "midday" | "afternoon" | "evening" | "night";
const PARTS: ReadonlySet<string> = new Set<Part>(["early", "morning", "midday", "afternoon", "evening", "night"]);

const TALK: Record<Part, string> = {
  early: "An early start",
  morning: "Neighbors meet on the way out",
  midday: "Talk over lunch",
  afternoon: "Talk through the afternoon",
  evening: "Talk on the way home",
  night: "Talk into the night",
};

const VOTE: Partial<Record<Part, string>> = { early: "The polls open", morning: "The polls are open", evening: "The last hours to vote" };

/** The part of the day a beat falls in: named, or told by its clock. */
export function partOf(entry: Pick<RunPlanEntry, "beat" | "clock">): Part {
  const named = entry.beat?.trim().toLowerCase() ?? "";
  if (PARTS.has(named)) return named as Part;
  const hour = Number(/^(\d{1,2}):/.exec(entry.clock ?? "")?.[1] ?? 12);
  return hour < 7 ? "early" : hour < 11 ? "morning" : hour < 14 ? "midday" : hour < 17 ? "afternoon" : hour < 21 ? "evening" : "night";
}

export function programmeWords(entry: RunPlanEntry): string {
  const phases = new Set((entry.phases ?? []).map(normalizePhase));
  const part = partOf(entry);
  // What a day is called says less than what is happening in it.
  if (phases.has("results")) return "The count";
  if (phases.has("decide")) return VOTE[part] ?? (phases.has("converse") ? "Voting, and talk outside the polls" : "The polls are open");
  if (entry.label) return typeset(entry.label);
  if (phases.has("aftermath")) return "The morning after";
  if (phases.has("news")) return phases.has("opinion") ? "News, and time to think about it" : "News comes in";
  if (phases.has("converse")) return phases.has("opinion") && part === "evening" ? "Talk on the way home, then time to think" : TALK[part];
  if (phases.has("opinion")) return part === "evening" || part === "night" ? "A quiet evening to think it over" : "Time to think it over";
  return phases.has("seed") ? "The day starts" : "The town goes about its day";
}
