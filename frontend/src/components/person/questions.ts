/**
 * questions — what you might ask somebody, knowing who they are.
 *
 * Three things a stranger could say to this one person: about what worries
 * them, about somebody they know, about where they stand. Built from the
 * persona and the run, so nobody is asked about something that is not theirs.
 * Once one has been asked the next takes its place. Pure module.
 */
import type { OpinionPoint } from "../../lib/attribution";
import { displayNames } from "../../lib/story/names";
import type { AgentState } from "../../types/messages";
import { closest, tiesOf, type Tie } from "./ties";

export interface Asking {
  agent: AgentState;
  /** Everyone, by id; without it nobody they know can be named. */
  people?: Record<string, AgentState>;
  /** Their opinions so far, oldest first. */
  history?: readonly OpinionPoint[];
  undecidedId: string;
  labelOf: (optionId: string) => string;
}

/** The subject of a persona's note: no brackets, no afterthought. */
function subject(note: string): string {
  return note.replace(/\s*\([^)]*\)/g, "").split(/\s[—–]\s|,\s/)[0].trim().replace(/[.;:]+$/, "")
    .replace(/^(?:his|her|their)\s/i, "your ")
    .replace(/^(?=(?:cost|safety|future|price) of\b)/i, "the ");
}

/** Notes are written about somebody; some cannot be said to their face. */
const sayable = (note: string): boolean => !/\b(?:he|she|they|his|hers?|their|him|them)\b/i.test(subject(note));

const TROUBLE = /\b(?:cost|price|bill|tax|rent|debt|risk|premium|prescription|loss|losing|threat|afraid|fear|enforcement|deport|crime|hate|antisemitism|islamophobia|flood|ero(?:ding|sion)|washed|suspension|locked|closing|clos(?:ed|ure)|destroy|doubl|borrow|unfunded|liability|pension|empty|leaving|traffic|paperwork|affordability|uninsured|theft|reassess|class sizes|politicians|doing to us|making the|hanging on|keeping)/i;

export function aboutConcern(note: string): string {
  const what = subject(note);
  if (/^whether\b/i.test(what)) return `What makes you wonder ${what}?`;
  return TROUBLE.test(what) ? `What worries you most about ${what}?` : `How did you come to care about ${what}?`;
}

export function aboutTie(tie: Tie, name: string): string {
  switch (tie.kind) {
    case "friend":
    case "old friend": return `How did you and ${name} become friends?`;
    case "sparring partner": return `What do you and ${name} argue about?`;
    case "protege": return `What do you see in ${name}?`;
    case "elder": return `What have you learned from ${name}?`;
    case "neighbor": return `What is it like living near ${name}?`;
    case "acquaintance":
    case "customer": return `How do you know ${name}?`;
    default: return `What do you and ${name} talk about?`;
  }
}

/** About the last time they changed their mind, or why they have not. */
function aboutStance({ agent, history = [], undecidedId, labelOf }: Asking): string {
  for (let i = history.length - 1; i >= 0; i--) {
    const to = history[i].candidate;
    const from = history[i].from ?? (i > 0 ? history[i - 1].candidate : null);
    if (from === null || from === to) continue;
    if (to === undecidedId) return `What gave you doubts about ${labelOf(from)}?`;
    return from === undecidedId ? `What brought you around to ${labelOf(to)}?` : `What made you leave ${labelOf(from)} for ${labelOf(to)}?`;
  }
  const now = agent.opinion?.candidate;
  return !now || now === undecidedId ? "What would help you decide?" : `What do you see in ${labelOf(now)}?`;
}

/** Best first. The panel offers the first three that have not been asked. */
export function questionsFor(asking: Asking): string[] {
  const { agent, people, undecidedId } = asking;
  const notes = (agent.top_concerns ?? agent.opinion?.top_issues ?? []).filter((n) => n && sayable(n));
  const [first, ...others] = notes.map(aboutConcern);
  const tie = people ? closest(tiesOf(agent, people)) : null;
  const friend = tie && people ? displayNames([people[tie.id]])[tie.id].short : null;
  const decided = agent.opinion && agent.opinion.candidate !== undecidedId;
  const list = [
    first,
    tie && friend ? aboutTie(tie, friend) : null,
    aboutStance(asking),
    others[0],
    decided ? "What could still change your mind?" : "Whose opinion do you trust most?",
    "What does an ordinary day look like for you?",
    others[1],
  ];
  return [...new Set(list.filter((q): q is string => Boolean(q)))];
}
