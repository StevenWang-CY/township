/**
 * telling — the scenes of a town, as the page tells them.
 *
 * A recording comes with a story: its scenes are already chosen, titled and
 * in order. A live town has none, so its scenes are read off the events as
 * they arrive, once each, and titled by the same narrator. Both come out the
 * same shape, and one page tells them. Pure module.
 */
import type { WsState } from "../../hooks/useWebSocket";
import { readCauses, type Cause } from "../../lib/attribution";
import { stayedAway } from "../../lib/ballots";
import { captionForCount, captionForNews, captionForTalk, captionForTurn, captionForVote, newTold, type Cast } from "../../lib/story/narrate";
import { CAPTION_MAX } from "../../lib/story/pace";
import { isScene, type StoryCause, type StoryScene, type TalkStep, type TownStory } from "../../lib/story/types";
import type { SimulationEvent } from "../../types/messages";

export interface Told {
  key: string;
  /** Its step in the story, when there is one to go back to. */
  index?: number;
  day: number | null;
  scene: StoryScene;
}

/** Every scene of a cut, in order. */
export function toldFromStory(story: TownStory): Told[] {
  const out: Told[] = [];
  let d = 0;
  story.steps.forEach((step, index) => {
    while (d + 1 < story.days.length && story.days[d + 1].at <= step.from) d++;
    if (isScene(step)) out.push({ key: `s${index}`, index, day: story.days[d]?.day ?? null, scene: step });
  });
  return out;
}

export interface TellingContext {
  town: string;
  /** What the town is called. */
  name: string;
  undecidedId: string;
  cast: Cast;
  /** Somebody with a story of their own. Their neighbors fill the street, and
   *  the page only when they change somebody's mind. */
  known: (agentId: string) => boolean;
  /** The name the record files somebody under. */
  filedAs?: (agentId: string) => string | undefined;
  /** What an issue is called in the middle of a sentence. */
  issue?: (id: string) => string | null;
}

type Run = Pick<WsState, "events" | "eventHistoryStart" | "opinionHistory">;

/** The scenes of a town that nobody has cut, from what it has done so far. */
export class Telling {
  private told: Told[] = [];
  private said = newTold();
  private readonly talks = new Map<string, TalkStep>();
  private readonly talkingIn = new Map<string, string>();
  private readonly stood = new Map<string, string>();
  private readonly met = new Map<string, number>();
  private readonly headlines = new Set<string>();
  private day: number | null = null;
  private beat: string | null = null;
  private clock: string | null = null;
  /** Index of the next event to read, and of the first one of this run. */
  private next = 0;
  private first = -1;

  constructor(private readonly ctx: TellingContext) {}

  /** Everything so far. The list is a new one whenever anything was added. */
  read(run: Run): Told[] {
    const end = run.eventHistoryStart + run.events.length;
    // A new run, or a step back in a recording: the book starts again.
    if (run.eventHistoryStart !== this.first || end < this.next) this.begin(run.eventHistoryStart);
    if (this.next === end) return this.told;
    this.told = [...this.told];
    for (; this.next < end; this.next++) this.hear(run.events[this.next - run.eventHistoryStart], this.next, run);
    return this.told;
  }

  private begin(first: number): void {
    this.told = [];
    this.said = newTold();
    for (const kept of [this.talks, this.talkingIn, this.stood, this.met, this.headlines]) kept.clear();
    this.day = this.beat = this.clock = null;
    this.first = this.next = first;
  }

  private hear(e: SimulationEvent, at: number, run: Run): void {
    const { town, name, undecidedId, cast } = this.ctx;
    const span = { from: at, to: at + 1, ms: 0 };
    const add = (key: string, scene: StoryScene) => { this.told.push({ key, day: this.day, scene }); };
    switch (e.type) {
      case "simulation_started":
        for (const a of e.agents) if (a.opinion) this.stood.set(a.id, a.opinion.candidate);
        return;
      case "round_started":
        if (e.town && e.town !== town) return;
        if (typeof e.day === "number") this.day = e.day;
        this.beat = e.beat ?? null;
        return;
      case "world_clock_tick":
        if (!e.town || e.town === town) this.clock = `${e.hour}:${String(e.minute).padStart(2, "0")}`;
        return;
      case "conversation_started": {
        const c = e.conversation;
        if (c.town && c.town !== town) return;
        for (const p of c.participants) this.talkingIn.set(p, c.id);
        if (!c.participants.some(this.ctx.known)) return;
        const pair = [...c.participants].sort().join("|");
        const before = this.met.get(pair) ?? 0;
        this.met.set(pair, before + 1);
        const caption = captionForTalk({
          id: c.id, people: c.participants, place: c.location, topic: c.matter?.label ?? c.topic ?? "", before, beat: this.beat,
          stances: Object.fromEntries(c.participants.flatMap((id) => { const o = this.stood.get(id); return o ? [[id, o]] : []; })),
        }, cast, this.said);
        const talk: TalkStep = {
          ...span, kind: "talk", id: c.id, people: c.participants, place: c.location, topic: c.matter?.label ?? caption.topic,
          // The new engine says why they met, which is a better title than what about.
          ...(c.why ? { title: c.why.text.replace(/\.$/, "") } : { title: caption.title, setup: caption.setup }), lead: 0, lines: [], before,
        };
        this.talks.set(c.id, talk);
        return add(`t${c.id}`, talk);
      }
      case "agent_speech": {
        if (e.town !== town) return;
        const talk = this.talks.get(e.conversation_id ?? this.talkingIn.get(e.agent_id) ?? "");
        talk?.lines.push({ at, agentId: e.agent_id, pages: [e.text], ms: 0, tone: e.sentiment ?? "neutral" });
        return;
      }
      case "conversation_ended": {
        const talk = this.talks.get(e.conversation_id);
        // Older records keep people's private notes where this says how it went.
        if (talk && e.summary && e.summary.length <= CAPTION_MAX && !e.summary.includes(";")) talk.after = e.summary;
        return;
      }
      case "opinion_changed": {
        const point = run.opinionHistory[e.agent_id]?.find((p) => p.eventCursor === at + 1);
        const was = e.old_opinion?.candidate ?? point?.from ?? this.stood.get(e.agent_id) ?? null;
        const now = e.new_opinion.candidate;
        this.stood.set(e.agent_id, now);
        if (e.town !== town || !was || was === now) return;
        const because = readCauses({ agentId: e.agent_id, from: was, to: now, influences: point?.influences ?? e.influences ?? [] }, {
          participants: (id) => this.talks.get(id)?.people,
          name: this.ctx.filedAs,
          headline: (_, start) => [...this.headlines].find((h) => start && h.startsWith(start)) ?? (start || null),
        }, undecidedId).filter((c) => c.note || c.headline).slice(0, 4).map((c): StoryCause => ({
          kind: c.kind === "word" ? "event" : c.kind, agentId: c.agentId ?? undefined, talkId: c.talkId ?? undefined, note: this.reason(c), weight: c.weight,
        }));
        const caption = captionForTurn({
          id: String(at), agentId: e.agent_id, was: was === undecidedId ? undecidedId : was, now, confidence: e.new_opinion.confidence,
          by: because.flatMap((c) => (c.agentId ? [{ agentId: c.agentId, place: c.talkId ? this.talks.get(c.talkId)?.place : undefined }] : [])),
          news: because[0]?.kind === "news", cites: because.length > 0,
        }, cast, this.said);
        return add(`o${at}`, { ...span, kind: "turn", at, agentId: e.agent_id, was, now, ...caption, because });
      }
      case "news_injected":
        if (e.towns?.length && !e.towns.includes(town)) return;
        // Each town's round carries the same headline: tell it once.
        if (this.headlines.has(e.headline)) return;
        this.headlines.add(e.headline);
        return add(`n${at}`, { ...span, kind: "news", at, headline: e.headline, ...captionForNews({ id: String(at), town: name, beat: this.beat }, this.said) });
      case "ballot_cast": {
        if (e.town !== town || !this.ctx.known(e.agent_id)) return;
        const vote = { agentId: e.agent_id, option: e.option, reason: e.reason, clock: this.clock, eligible: true };
        return add(`b${at}`, { ...span, kind: "vote", agentId: e.agent_id, eligible: true, ...(stayedAway(e) ? { absent: true as const } : {}), ...captionForVote(vote, cast) });
      }
      case "election_result":
        if (e.town !== town) return;
        return add(`c${at}`, { ...span, kind: "count", ...captionForCount({ clock: this.clock, town: name }), closing: [] });
      default:
    }
  }

  /** A reason as it reads beside whoever gave it. A headline stands whole,
   *  the engine's shorthand is put into words, and theirs are left alone. */
  private reason({ kind, note, argued, headline }: Cause): string {
    if (kind === "news" && headline && (argued || headline.startsWith(note))) return headline;
    const option = argued && this.ctx.cast.option(argued.option);
    if (!argued || !option) return note;
    const issue = argued.issue && this.ctx.issue?.(argued.issue);
    return `${issue ? `Talked about ${issue}, and made` : "Made"} the case for ${option}.`;
  }
}

/** A live town has more than one talk at a time, and the stage tells one of
 *  them. The page keeps to that one, and turns to whatever came of it once it
 *  is over. `key` is the scene to tell; `on`, whether it is still going on. */
export function onStage(told: readonly Told[], stage: { id: string; over: boolean } | null): { key: string; on: boolean } | null {
  if (!stage) return null;
  const at = told.findIndex((t) => t.scene.kind === "talk" && t.scene.id === stage.id);
  if (at < 0) return null;
  const since = stage.over ? told.slice(at + 1).filter((t) => t.scene.kind !== "talk").at(-1) : undefined;
  return since ? { key: since.key, on: false } : { key: told[at].key, on: !stage.over };
}

/** How many lines of a talk have been heard at a moment of it. */
export function linesHeard(talk: TalkStep, into: number): number {
  let t = talk.lead;
  let n = 0;
  for (const l of talk.lines) {
    if (into < t) break;
    n++;
    t += l.ms;
  }
  return n;
}
