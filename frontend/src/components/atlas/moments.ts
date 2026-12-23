/**
 * moments — what each town is in the middle of.
 *
 * The map shows every town at once, so each gets one breath: who is talking
 * and about what, how its residents lean, and the last thing that happened
 * there. A town's cut of the recording says these best, in the narrator's own
 * words; without one (a live run, an uncut recording) the same facts are read
 * straight off the reducer. Nothing is guessed, ranked or predicted.
 */
import type { WsState } from "../../hooks/useWebSocket";
import type { OpinionPoint } from "../../lib/attribution";
import { typeset } from "../../lib/story/cut";
import { displayNames } from "../../lib/story/names";
import { homeOf, isVoice } from "../../lib/story/record";
import { isScene, type StoryScene, type TownStory } from "../../lib/story/types";
import { capital, count, placePhrase } from "../../lib/story/words";
import type { AgentState, Conversation, ElectionTally, TownId } from "../../types/messages";
import { whenWas, type Moment } from "./when";
import { aboutWhat, stillTrue, subject, together } from "./words";

export interface Lean { id: string; count: number }

/** Someone on the postcard, and where they stand. */
export interface Face { id: string; name: string; stance: string; confidence: number }

export interface TownMoment {
  town: TownId;
  /** Lettered under the town's name: who, and what they are talking about. */
  now: { who: string; what: string } | null;
  /** Who to draw there: the people that line is about. */
  people: string[];
  /** It is happening this minute, not just this evening. */
  live: boolean;
  /** The last thing that happened there, told in one sentence. */
  last: { text: string; when: string | null } | null;
  /** Who this is about and what they have to decide. */
  premise: string;
  /** Three faces for the postcard. */
  faces: Face[];
  /** Residents by stance, in the scenario's order, undecided last. */
  lean: Lean[];
  residents: number;
}

export interface MomentInput {
  /** The reducer, at any position. */
  state: Pick<
    WsState,
    "agents" | "conversations" | "headlines" | "opinionHistory" | "ballots" | "townResults" | "roundSignals" | "currentRound" | "eventCursor"
  >;
  residents: readonly AgentState[];
  towns: ReadonlyArray<{ id: TownId; name: string }>;
  stories?: Partial<Record<TownId, TownStory | null>>;
  /** What the run's plan says about a round: its day, its date, its hour. */
  plan: (round: number | null) => Moment | undefined;
  /** Where the calendar stands; null when the recording has none. */
  today: Moment | null;
  /** Option ids in chart order, undecided last. */
  stanceIds: readonly string[];
  undecidedId: string;
  labelOf: (optionId: string) => string;
}

/** One idea, in no more than two lines of a postcard. */
const SENTENCE = 84;

/* ── How a town leans ───────────────────────────────────────── */

export function leanOf(residents: readonly AgentState[], stanceIds: readonly string[], undecidedId: string): Lean[] {
  const counts = new Map(stanceIds.map((id) => [id, 0]));
  for (const a of residents) {
    const id = a.opinion?.candidate;
    const known = id && counts.has(id) ? id : undecidedId;
    counts.set(known, (counts.get(known) ?? 0) + 1);
  }
  return [...counts].map(([id, count]) => ({ id, count }));
}

/** The ring, in words: "9 lean to Mejia, 2 to Hathaway, 7 undecided". They
 *  lean, and that is not a count of votes: some of them never cast one. */
export function leanInWords(lean: readonly Lean[], undecidedId: string, labelOf: (id: string) => string): string {
  return lean
    .filter((l) => l.count > 0)
    .map((l, i) => (l.id === undecidedId ? `${l.count} undecided` : `${l.count} ${i > 0 ? "" : l.count === 1 ? "leans " : "lean "}to ${labelOf(l.id)}`))
    .join(", ");
}

/* ── Reading the record ─────────────────────────────────────── */

interface Teller { nameOf: (id: string) => string; labelOf: (id: string) => string; undecidedId: string }
interface Heard { talk: Conversation; open: boolean }
interface Turn { agentId: string; from: string; point: OpinionPoint }

/** Finished talks worth looking back on. */
const RECENT = 6;

/** A town's talks this round, and the last few that are over. Read from the
 *  end: a campaign has a thousand of them, and this runs ten times a second. */
function talksOf(all: readonly Conversation[], town: TownId, round: number): { tonight: Conversation[]; over: Conversation[] } {
  const tonight: Conversation[] = [];
  const over: Conversation[] = [];
  for (let i = all.length - 1; i >= 0; i--) {
    const talk = all[i];
    if (talk.town !== town) continue;
    if (talk.round < round && over.length === RECENT) break;
    if (talk.round === round) tonight.unshift(talk);
    if (talk.summary && over.length < RECENT) over.unshift(talk);
  }
  return { tonight, over };
}

/** The talk most worth lettering: still going, between people the scenario
 *  wrote, and the latest of those. */
function heard(talks: readonly Conversation[], agents: MomentInput["state"]["agents"]): Heard | null {
  let best: (Heard & { weight: number }) | null = null;
  for (const talk of talks) {
    const open = !talk.summary && talk.participants.some((p) => agents[p]?.activity === "talking");
    const weight = (open ? 10 : 0) + talk.participants.filter((p) => isVoice(agents[p])).length;
    if (!best || weight >= best.weight) best = { talk, open, weight };
  }
  return best;
}

/** The last time anyone who lives here moved from one stance to another. */
function lastTurn(here: readonly AgentState[], history: MomentInput["state"]["opinionHistory"]): Turn | null {
  let best: Turn | null = null;
  for (const a of here) {
    const points = history[a.id] ?? [];
    for (let i = points.length - 1; i >= 0; i--) {
      const point = points[i];
      const from = point.from ?? points[i - 1]?.candidate ?? null;
      if (from === null || from === point.candidate) continue;
      if (!best || point.eventCursor > best.point.eventCursor) best = { agentId: a.id, from, point };
      break;
    }
  }
  return best;
}

/** A full stop, unless the words bring their own: "Frank Jr.", "Who won?" */
const stop = (words: string): string => (/[.!?]$/.test(words) ? words : `${words}.`);
/** All of it if it fits on two lines, the plain half if not. */
const fits = (whole: string, plain: string): string => (whole.length <= SENTENCE ? whole : plain);

function tellTalk(people: string[], topic: string, place: string, t: Teller): string {
  const who = together(people.map(t.nameOf));
  const what = stop(`${who} talked ${topic ? `about ${typeset(topic)}` : "for a while"}`);
  // Where comes first: "about Saturdays at the library at the factory" is a maze.
  return place ? fits(`${capital(typeset(placePhrase(place)))}, ${what}`, what) : what;
}

/** Why someone's mind changed, when the record names one thing. */
function because(cause: { partner?: string | null; news?: boolean }, agentId: string, t: Teller): string {
  if (cause.partner && cause.partner !== agentId) return ` after talking with ${t.nameOf(cause.partner)}`;
  return cause.news ? " after reading the news" : "";
}

/** What a change of mind was, in the words the page beside the town uses. */
const changed = (was: string, now: string, t: Teller): string => (
  now === t.undecidedId ? `let go of ${t.labelOf(was)}`
    : was === t.undecidedId ? `leaned toward ${t.labelOf(now)}`
      : `left ${t.labelOf(was)} for ${t.labelOf(now)}`);

function tellTurn(agentId: string, was: string, now: string, cause: string, t: Teller): string {
  const what = `${t.nameOf(agentId)} ${changed(was, now, t)}`;
  return fits(`${what}${cause}.`, `${what}.`);
}

function tellPoint({ agentId, from, point }: Turn, t: Teller): string {
  const partner = point.trigger?.partner_ids?.[0]
    ?? point.influences.find((i) => i.kind === "conversation" && i.agent_id)?.agent_id;
  return tellTurn(agentId, from, point.candidate, because({ partner, news: point.trigger?.kind === "news" }, agentId, t), t);
}

/* ── Reading a town's cut ───────────────────────────────────── */

/** The scene that is on at an event. */
function sceneAt(story: TownStory, cursor: number): StoryScene | null {
  const step = story.steps.find((s) => cursor > s.from && cursor <= s.to);
  return step && isScene(step) ? step : null;
}

/** The last scene whose point has already been made by an event. */
function sceneBefore(story: TownStory, cursor: number): StoryScene | null {
  for (let i = story.steps.length - 1; i >= 0; i--) {
    const step = story.steps[i];
    if (!isScene(step) || step.from >= cursor) continue;
    if (step.kind === "turn" || step.kind === "news" ? step.at < cursor : step.to <= cursor) return step;
  }
  return null;
}

/** A scene as one sentence that can stand on a card by itself. */
function tellScene(scene: StoryScene, t: Teller): string {
  switch (scene.kind) {
    case "talk":
      return tellTalk(scene.people, scene.topic, scene.place, t);
    case "turn": {
      // Its title is written for someone who watched the scene. Here it is
      // the change itself that has to be told.
      const [first] = scene.because;
      const cause = because({ partner: first?.kind === "talk" ? first.agentId : null, news: first?.kind === "news" }, scene.agentId, t);
      return tellTurn(scene.agentId, scene.was, scene.now, cause, t);
    }
    case "news":
      return `The news came in: \u201C${stop(typeset(scene.headline.trim()))}\u201D`;
    default:
      return stop(typeset(scene.title.trim()));
  }
}

/** The same scene while it is on, for under the town's name. A change of mind
 *  is not given away before it has happened. */
function letterScene(scene: StoryScene, cursor: number, t: Teller): Pick<TownMoment, "now" | "people"> {
  switch (scene.kind) {
    case "talk":
      return { now: { who: together(scene.people.map(t.nameOf)), what: typeset(scene.topic) }, people: scene.people.slice(0, 3) };
    case "turn": {
      const what = scene.at >= cursor ? "thinking it over" : changed(scene.was, scene.now, t);
      return { now: { who: t.nameOf(scene.agentId), what }, people: [scene.agentId] };
    }
    case "news":
      return { now: { who: "", what: "reading the news" }, people: [] };
    case "vote":
      return { now: { who: t.nameOf(scene.agentId), what: !scene.eligible ? "with no ballot to cast" : scene.absent ? "away from the polls" : "at the ballot box" }, people: [scene.agentId] };
    case "count":
      return { now: { who: "", what: "the count is in" }, people: [] };
  }
}

/* ── A town's moment ────────────────────────────────────────── */

interface Known {
  story: TownStory | null;
  tally: ElectionTally | undefined;
  /** The town's own round, by the clock. */
  round: number;
  turn: Turn | null;
  /** Its last few finished talks. */
  over: Conversation[];
}

/** When a scene was: its own morning or evening where the record says, or the
 *  day its cut puts it in. */
function momentOf(scene: StoryScene, story: TownStory, { state, plan }: MomentInput): Moment | null {
  const round = scene.kind === "talk" ? state.conversations.find((c) => c.id === scene.id)?.round
    : scene.kind === "turn" ? state.opinionHistory[scene.agentId]?.find((p) => p.eventCursor === scene.at + 1)?.round
      : scene.kind === "news" ? state.headlines.find((h) => h.headline === scene.headline)?.round
        : scene.kind === "vote" ? state.ballots[scene.agentId]?.round
          : null;
  return (round != null && plan(round)) || story.days.reduce<Moment | null>((best, d) => (d.at <= scene.from ? d : best), null);
}

function lastThing({ story, tally, round, turn, over }: Known, input: MomentInput, teller: Teller): TownMoment["last"] {
  const { state, plan, today } = input;
  const scene = story ? sceneBefore(story, state.eventCursor) : null;
  if (story && scene) return { text: tellScene(scene, teller), when: whenWas(momentOf(scene, story, input), today) };
  if (tally) {
    return { text: tally.winner ? `The count went to ${teller.labelOf(tally.winner)}.` : "The count was a tie.", when: whenWas(plan(round), today) };
  }
  const talk = heard(over, state.agents)?.talk;
  const since = turn ? plan(turn.point.round) : undefined;
  // A change of mind is what the town remembers for the rest of the day.
  if (turn && (!talk || turn.point.round === round || (since?.day != null && since.day === today?.day))) {
    return { text: tellPoint(turn, teller), when: whenWas(since, today) };
  }
  return talk ? { text: tellTalk(talk.participants, aboutWhat(talk), talk.location, teller), when: whenWas(plan(talk.round), today) } : null;
}

/** Who this is about: in the cut's words, or who, how many, and why. */
function premiseOf({ story, tally }: Known, leads: string[], residents: number, today: Moment | null, t: Teller): string {
  if (story?.premise) {
    const later = (today?.day ?? 0) > (story.days[0]?.day ?? 0);
    return typeset(later ? stillTrue(story.premise) : story.premise);
  }
  if (leads.length === 0) return "";
  const others = residents - leads.length;
  const who = leads.map(t.nameOf);
  // A couple is already an "and", so the list needs its last comma.
  const and = who.some((n) => n.includes(" and ")) ? ", and" : " and";
  const all = others > 0 ? `${who.join(", ")}${and} ${count(others)} neighbor${others === 1 ? "" : "s"}` : together(who);
  // Not "have voted": some of them may not.
  return `${all} ${tally ? "live here" : "are making up their minds"}.`;
}

let called: { cast: string; names: ReturnType<typeof displayNames> } | null = null;

/** What to call everyone. Telling two Chrises apart takes a look at the whole
 *  cast, and a run keeps its cast, so it is worked out once. */
function namesOf(residents: readonly AgentState[]): ReturnType<typeof displayNames> {
  const cast = residents.map((a) => a.id).join("|");
  if (called?.cast !== cast) called = { cast, names: displayNames(residents) };
  return called.names;
}

export function momentsOf(input: MomentInput): Record<TownId, TownMoment> {
  const { state, residents, stories, stanceIds, undecidedId, labelOf } = input;
  const names = namesOf(residents);
  const teller: Teller = { nameOf: (id) => typeset(names[id]?.short ?? state.agents[id]?.name ?? id), labelOf, undecidedId };
  const out: Record<TownId, TownMoment> = {};
  for (const { id: town } of input.towns) {
    const here = residents.filter((a) => homeOf(a) === town);
    const lean = leanOf(here, stanceIds, undecidedId);
    const story = stories?.[town] ?? null;
    const round = state.roundSignals[town]?.round ?? state.currentRound;
    const { tonight: talks, over } = talksOf(state.conversations, town, round);
    const tonight = heard(talks, state.agents);
    const scene = story ? sceneAt(story, state.eventCursor) : null;
    const turn = lastTurn(here, state.opinionHistory);
    const tally = state.townResults[town];

    const voted = here.map((a) => state.ballots[a.id]?.round).find((r) => r !== undefined);
    const votingDay = voted !== undefined && (voted === round || input.plan(voted)?.day === input.today?.day);
    let now: TownMoment["now"] = null;
    let people: string[] = [];
    if (scene) ({ now, people } = letterScene(scene, state.eventCursor, teller));
    else if (votingDay && tally) now = { who: "", what: "the count is in" };
    else if (votingDay && voted === round) now = { who: "", what: "at the ballot box" };
    else if (tonight) {
      const { participants, topic } = tonight.talk;
      now = { who: together(participants.map(teller.nameOf)), what: subject(topic) || "talking" };
      people = participants.slice(0, 3);
    }

    const facts: Known = { story, tally, round, turn, over };
    const byId = new Map(here.map((a) => [a.id, a]));
    const leads = (story?.leads.length ? story.leads : here.filter(isVoice).map((a) => a.id)).slice(0, 3);
    out[town] = {
      town, now, people, lean, residents: here.length,
      live: Boolean(tonight?.open || scene) || (turn !== null && turn.point.round === round),
      last: lastThing(facts, input, teller),
      premise: premiseOf(facts, leads, here.length, input.today, teller),
      faces: leads.map((id) => {
        const { candidate, confidence = 0 } = byId.get(id)?.opinion ?? {};
        return { id, name: teller.nameOf(id), stance: candidate || undecidedId, confidence };
      }),
    };
  }
  return out;
}

/** Hands back the very same object for as long as a town's moment stays the
 *  same, so nothing is redrawn while nothing happens. */
export function keeper(): (fresh: Record<TownId, TownMoment>) => Record<TownId, TownMoment> {
  const kept = new Map<TownId, { key: string; moment: TownMoment }>();
  return (fresh) => Object.fromEntries(Object.entries(fresh).map(([town, moment]) => {
    const key = JSON.stringify(moment);
    const before = kept.get(town);
    if (before?.key === key) return [town, before.moment];
    kept.set(town, { key, moment });
    return [town, moment];
  }));
}
