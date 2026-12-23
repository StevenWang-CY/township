/**
 * notes — the editor's hand.
 *
 * `scenarios/<id>/demo/notes.json` holds what a person wrote about a
 * recording: premises, titles, the best captions, and which exact words to
 * hear. The builder merges it over its own choices and refuses any quote that
 * is not in the recording. A scene listed here is always in the cut.
 */

export interface TalkNote {
  /** Conversation id. */
  talk: string;
  title?: string;
  topic?: string;
  setup?: string;
  after?: string;
  /** What to hear: the line's event index, then its pages, word for word. A
   *  page may begin with "… " where words before it were passed over. An
   *  empty list lets them meet without a word, which is all that can be shown
   *  of a talk made of the engine's own stock lines. */
  say?: Array<[number, ...string[]]>;
  /** The line that matters most. */
  key?: number;
  /** English for lines in another language, by event index, page by page. */
  gloss?: Record<string, string[]>;
}

/** Something they said, in one breath or page by page, and its English. */
export interface Quote { quote: string | string[]; gloss?: string | string[] }
export interface TurnNote {
  /** The event at which the mind changed. */
  turn: number;
  title?: string;
  setup?: string;
  after?: string;
  /** The recorded causes worth telling, in order, each in a plain sentence of
   *  the narrator's: whose words did it (an agent id, "news", or "own" for the
   *  resident's own thinking), and what they were. A cause that is not on
   *  record cannot be added, one that is left out is not told, and an empty
   *  list lets the setup say it all. */
  because?: Array<[who: string, say: string]>;
}
export interface NewsNote extends Partial<Quote> { news: string; title?: string; who?: string }
export interface VoteNote extends Partial<Quote> { vote: string; title?: string }
export interface CountNote { count: true; title?: string; closing?: Array<Quote & { who: string }> }
export type SceneNote = TalkNote | TurnNote | NewsNote | VoteNote | CountNote;

export interface TownNotes {
  premise?: string;
  /** Whose story this is, when counting scenes would get it wrong. */
  leads?: string[];
  days?: Record<string, { title?: string; line?: string }>;
  scenes?: SceneNote[];
  /** The scenes above are the whole cut. Only the changes of mind they leave
   *  out, and what caused them, are added. */
  complete?: boolean;
  /** Conversations, headlines and ballots to leave out. */
  skip?: string[];
}

export interface Notes {
  /** How a neighbor says a place: `"Public Library": "at the library"`. */
  places?: Record<string, string>;
  /** Short labels for the scenario's subjects. */
  topics?: Record<string, string>;
  /** By recording id, then town id. */
  recordings?: Record<string, Record<string, TownNotes>>;
}

export const isTalkNote = (n: SceneNote): n is TalkNote => "talk" in n;
export const isTurnNote = (n: SceneNote): n is TurnNote => "turn" in n;
export const isNewsNote = (n: SceneNote): n is NewsNote => "news" in n;
export const isVoteNote = (n: SceneNote): n is VoteNote => "vote" in n;
export const isCountNote = (n: SceneNote): n is CountNote => "count" in n;
