/**
 * pace — how long a thing deserves.
 *
 * Reading time decides everything. A page of speech is held for its length at
 * 17 characters a second plus a breath; a caption goes a little slower,
 * because the eye is also on the people.
 */

export const PAGE_MAX = 90;
export const CAPTION_MAX = 84;
export const TOPIC_MAX = 34;

const PAGE_CPS = 17;
const CAPTION_CPS = 15;
const HEADLINE_CPS = 25;

/** Milliseconds a page of speech stays up. */
export function pageMs(text: string): number {
  return Math.max(1500, Math.round(650 + (text.length / PAGE_CPS) * 1000));
}

export function pagesMs(pages: readonly string[]): number {
  return pages.reduce((sum, p) => sum + pageMs(p), 0);
}

/** Milliseconds a line of narration needs. */
export function captionMs(text: string | undefined): number {
  if (!text) return 0;
  return Math.min(7000, Math.max(2200, Math.round(800 + (text.length / CAPTION_CPS) * 1000)));
}

/** Shares of a turn's time: the cause is told, the ring changes, it is said.
 *  These and NEWS_SHARE are the player's (`demo/score.ts`); a test holds the
 *  two together, because a cut timed for other shares runs out of words. */
export const TURN_AT = 0.42;
export const TURN_AFTER = 0.56;
/** Share of a headline's time before somebody answers it. */
export const NEWS_SHARE = 0.46;

/** A change of mind: long enough to be told before and after, and to sit with. */
export function turnMs(setup: string | undefined, after: string | undefined): number {
  const told = (captionMs(setup) + 200) / TURN_AT;
  const said = (captionMs(after) + 500) / (1 - TURN_AFTER);
  return Math.round(Math.min(15_000, Math.max(8500, told, said)));
}

/** The paper, read in large type with a line above it, and then the answer. */
export function newsMs(title: string, headline: string, answer: readonly string[]): number {
  const paper = 700 + (title.length / PAGE_CPS + headline.length / HEADLINE_CPS) * 1000;
  return Math.round(Math.max(paper / NEWS_SHARE, (pagesMs(answer) + 250) / (1 - NEWS_SHARE)));
}

/** A walk to the ballot box, with a glance at the reason beside it. */
export function voteMs(title: string, reason: string | undefined): number {
  return Math.round(1200 + captionMs(title) + (reason ? 0.3 * pageMs(reason) : 0));
}

/** Everyone walks up and settles while the setup is read. */
export function leadMs(setup: string | undefined): number {
  return setup ? Math.max(3400, captionMs(setup) + 350) : 2600;
}

export const TIMES = {
  /** The date alone. */
  card: 2800,
  /** Before the first scene of the recording: straight to somebody talking. */
  opening: 2600,
  /** After the last word of a talk, before people turn to go. */
  silence: 1200,
  /** Two people seen talking, when what they said cannot be quoted. */
  wordless: 4200,
  /** The town living between two scenes of the same day. */
  between: 6000,
  /** Longer when a beat goes by in it and the light moves. */
  betweenBeats: 7000,
  /** Between a talk and the change of mind it led to: one thing, told twice. */
  sinkIn: 4000,
  /** After a change of mind, before anything else is asked of the viewer. */
  settle: 6000,
  /** What is left of a day once its last scene is over, and the start of one. */
  dusk: 3600,
  dawn: 2400,
  /** A day in which nothing in this town needed telling. */
  quietDay: 2800,
  /** Between two people at the ballot box. */
  queue: 3200,
  /** Lamps, and the first numbers going up, before anybody is quoted. */
  countOpens: 4200,
  /** After the last of them has spoken. */
  countCloses: 2500,
  /** The last look at the town. */
  farewell: 7000,
} as const;
