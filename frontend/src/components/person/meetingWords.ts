/**
 * meetingWords — the narrator's few lines about you and somebody.
 *
 * How you met, how it went, why nobody answered. Trust is a number to the
 * engine and never one here: it is said only when it turns. Pure module.
 */
import type { DisplayName } from "../../lib/story/names";
import { TRUST_BAND } from "../../types/messages";
import type { Failure } from "./useConversation";

const says = (who: DisplayName, one: string, two: string) => (who.plural ? two : one);

/** Before anybody speaks. */
export function openingLine(who: DisplayName, known: boolean, trust: number, here: boolean): string {
  if (!known) return `${here ? `You walked up to ${who.short}.` : `You stopped ${who.short} for a word.`} You had not met before.`;
  switch (TRUST_BAND(trust)) {
    case "friend": return `You found ${who.short} again, glad to see you.`;
    case "guarded": return `You found ${who.short} again, a little guarded.`;
    case "hostile": return `You found ${who.short} again. ${who.short} ${says(who, "was", "were")} not glad to see you.`;
    default: return `You found ${who.short} again.`;
  }
}

/** Said when their feeling about you turns a corner, and not before. */
export function feelingLine(before: number, after: number, who: DisplayName): string | null {
  const now = TRUST_BAND(after);
  if (TRUST_BAND(before) === now) return null;
  switch (now) {
    case "friend": return `${who.short} ${says(who, "counts", "count")} you as a friend now.`;
    case "warming": return `${who.short} ${says(who, "is", "are")} warming to you.`;
    case "guarded": return `${who.short} ${says(who, "has", "have")} grown guarded with you.`;
    case "hostile": return `${who.short} ${says(who, "does", "do")} not trust you.`;
  }
}

/** How a whole visit went, for the journal; nothing when it was unremarkable. */
export function partingLine(before: number, after: number, who: DisplayName): string | null {
  const turned = feelingLine(before, after, who);
  if (turned) return turned;
  if (after - before >= 4) return "You got along well.";
  return after - before <= -4 ? "It did not go well." : null;
}

export function failureLine(why: Failure, who: DisplayName): string {
  switch (why) {
    case "late": return `${who.short} did not answer within a minute.`;
    case "model": return `${who.short} could not answer. The program that speaks for them did not respond.`;
    case "nobody": return `The town’s server does not know ${who.short}.`;
    case "server": return `${who.short} could not hear you. The town’s server did not answer.`;
  }
}

/** Honest about the wait: a model can take a while, and it is not stuck. */
export function waitingLine(whose: "you" | "them", slow: boolean, who: DisplayName): string {
  if (whose === "you") return slow ? "Your character is still finding the words. It can take up to a minute." : "Your character is thinking of something to ask…";
  return slow ? `${who.short} ${says(who, "is", "are")} still thinking. It can take up to a minute.` : `${who.short} ${says(who, "is", "are")} thinking…`;
}
