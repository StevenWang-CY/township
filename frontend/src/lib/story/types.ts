/**
 * The story of a recording, town by town.
 *
 * A recording is every event of a run in the order the engine emitted them,
 * four towns interleaved. Nobody can watch that. A `TownStory` is one town's
 * cut of it: the same events in the same order, divided into steps that say
 * what is on stage, which exact words are heard, what the narrator adds, and
 * how long each thing deserves. It never changes an event and never invents
 * one; playing it to the end applies the whole recording.
 *
 * Built ahead of time by `scripts/build-story.mjs` from the recording and the
 * scenario package, committed beside the recording, and played by the replay.
 */

/** A town's cut. `steps` tile the recording exactly: the first starts at 0,
 *  each starts where the last ended, and the last ends at `events`. */
export interface TownStory {
  version: 1;
  scenario: string;
  feed: string;
  town: string;
  /** Events in the recording this was cut from (a stale cut is refused). */
  events: number;
  /** For the title card: who this is about and what they have to decide.
   *  One or two sentences, present tense, no option named. */
  premise: string;
  /** Residents whose story this mostly is, most present first (3 to 6). */
  leads: string[];
  /** Residents of this town whose own files give them no vote, if any. */
  cannotVote?: string[];
  days: StoryDay[];
  steps: StoryStep[];
  /** How the town leaned, beat by beat, for the river under the timeline. */
  river: RiverPoint[];
  /** Playing time at 1x: the sum of the steps. */
  ms: number;
}

export interface StoryDay {
  day: number;
  /** ISO date, when the recording has a calendar. */
  date: string | null;
  /** First event of the day. */
  at: number;
  /** What the day will be remembered for, in this town. Short. */
  title: string;
  /** Set when the calendar gives the day a role. */
  mark?: "debate" | "early-vote" | "election" | "after";
}

export interface RiverPoint {
  /** Event index the tally holds from. */
  at: number;
  day: number;
  /** Residents per option id, undecided included. */
  counts: Record<string, number>;
}

/** Events [from, to) and the time they take at 1x. */
interface Span {
  from: number;
  to: number;
  ms: number;
}

/** The town gets on with its day. Nothing is said. */
export interface PassStep extends Span { kind: "pass" }

/** A page turns: the date, and one line. */
export interface CardStep extends Span {
  kind: "card";
  day: number;
  title: string;
  line?: string;
}

/** Two or more people talk, and we hear them. */
export interface TalkStep extends Span {
  kind: "talk";
  /** The recording's conversation id. */
  id: string;
  people: string[];
  place: string;
  /** A short label for the subject (34 characters at most). */
  topic: string;
  /** For the rail: what happened here, in a few words a neighbor would use. */
  title: string;
  /** Narration before anyone speaks (84 characters at most). */
  setup?: string;
  /** Time for people to walk up before the first line. */
  lead: number;
  lines: StoryLine[];
  /** Narration once it is over. */
  after?: string;
  /** Whose mind this talk went on to change, and the event where it lands. */
  turned?: string;
  turnAt?: number;
  /** Times these people had already talked in this recording. */
  before: number;
}

export interface StoryLine {
  /** Index of the `agent_speech` event. */
  at: number;
  agentId: string;
  /** Whole sentences or clauses taken verbatim from the event's text. */
  pages: string[];
  ms: number;
  tone: "positive" | "negative" | "neutral";
  /** Some of what they said is not here; the rail has all of it. */
  trimmed?: boolean;
  /** The line a later change of mind points back to. */
  key?: boolean;
  /** What the speaker does while saying it, when the text itself says so. */
  gesture?: "nod" | "shake_head" | "shrug" | "laugh" | "point";
  /** English for a line in another language, by hand, page by page. Set it
   *  small under the words, never instead of them. */
  gloss?: string[];
}

/** Someone's mind changes. */
export interface TurnStep extends Span {
  kind: "turn";
  /** Index of the `opinion_changed` event. */
  at: number;
  agentId: string;
  /** Option ids; the scenario's undecided id included. */
  was: string;
  now: string;
  title: string;
  /** The cause, told before the change is seen. */
  setup?: string;
  /** What changed, or what they said of it. */
  after?: string;
  /** What the record cites, strongest first, pointing the way of the change. */
  because: StoryCause[];
}

export interface StoryCause {
  kind: "talk" | "news" | "event" | "own";
  /** The person who moved them, when it was one. */
  agentId?: string;
  /** The conversation, when it was one and it is in the recording. */
  talkId?: string;
  /** The recorded reason, cleaned of ids and verbatim otherwise, or what an
   *  editor made of it in a plain sentence. */
  note: string;
  weight: number;
}

/** A headline reaches town. */
export interface NewsStep extends Span {
  kind: "news";
  /** Index of the `news_injected` event. */
  at: number;
  headline: string;
  title: string;
  /** One resident's recorded reaction, verbatim, when there is a good one.
   *  `pages` is how it divides on a card; `gloss` its English, page by page. */
  reaction?: { agentId: string; text: string; pages?: string[]; gloss?: string[] };
}

/** Someone's moment at the ballot box, or outside it. */
export interface VoteStep extends Span {
  kind: "vote";
  agentId: string;
  title: string;
  /** Their recorded reason, verbatim. */
  reason?: string;
  /** Its English, when it was said in another language. */
  gloss?: string[];
  /** False for residents whose own story says they cannot vote. */
  eligible: boolean;
  /** They had a vote and never got to the polls: there is nobody at the box. */
  absent?: true;
}

/** The count. People before numbers. */
export interface CountStep extends Span {
  kind: "count";
  title: string;
  /** Last words for the leads, verbatim from the recording. `pages` is how
   *  they divide on a card, `gloss` their English page by page, and `ms` how
   *  long each is held, one after another, once the numbers are up. */
  closing: Array<{ agentId: string; text: string; pages?: string[]; gloss?: string[]; ms?: number }>;
}

export type StoryStep = PassStep | CardStep | TalkStep | TurnStep | NewsStep | VoteStep | CountStep;
/** Steps that appear in the rail and on the timeline. */
export type StoryScene = Exclude<StoryStep, PassStep | CardStep>;

export function isScene(step: StoryStep): step is StoryScene {
  return step.kind !== "pass" && step.kind !== "card";
}
