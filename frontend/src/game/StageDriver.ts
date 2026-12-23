/**
 * StageDriver — the record, acted out.
 *
 * Whoever holds the record (a replay's engine, a live socket) says what
 * happens and when; the scene knows how people do things. Between them, this
 * decides what the town shows of it. With a story, exactly the talks and
 * lines the cut keeps are staged, and the rest of the town goes on around
 * them as a murmur. Without one, the first talk to begin gets the stage, one
 * at a time, and everyone else murmurs. If somebody in it has already gone on
 * to another, that one is next.
 *
 * A jump (a seek, another town, a dropped connection) is not a burst of
 * events. The stage is set again from the state alone: people in place, a
 * talk under way if we landed inside one, and whatever anyone is still
 * carrying from a conversation that has not yet changed their mind.
 */
import Phaser from "phaser";
import type { ReplayEngine } from "../demo/engine";
import { NEWS_SHARE, TURN_AT, VOTE_AT, voterAt, type Placed } from "../demo/score";
import type { WsState } from "../hooks/useWebSocket";
import { hasVoted } from "../lib/ballots";
import { cameToAVote, leaderOf, roundDecides } from "../lib/election";
import { reducedMotion } from "../lib/motion";
import { captionForCount, captionForDay, captionForNews, captionForTalk, captionForTurn, castOf, newTold, type Cast } from "../lib/story/narrate";
import { CAPTION_MAX, TIMES, captionMs, pageMs } from "../lib/story/pace";
import type { CountStep, NewsStep, TalkStep, TurnStep } from "../lib/story/types";
import { daysBetween } from "../lib/story/words";
import { heardToday, peopleHere, planOf, positionsHere, townEnv, townsfolk, type ElectionFrame } from "../lib/townState";
import type { AgentState, Conversation, EmotionalResponse, SimulationEvent, TownId, VoteImpact } from "../types/messages";
import type { TownScene } from "./TownScene";
import type { Talk } from "./town/Staging";
import { TalkQueue } from "./town/TalkQueue";
import type { Thread } from "./town/Threads";
import { pagesOf } from "./people/pages";

/** Where the record comes from, live or recorded. */
export interface TownFeed {
  /** Everything known this instant. */
  readonly state: WsState;
  /** Something worth rendering changed (a few times a second at most). */
  subscribe(fn: () => void): () => void;
  /** An event happened just now. */
  onEvent(fn: (event: SimulationEvent, index: number) => void): () => void;
  /** We are somewhere else now. */
  onJump(fn: () => void): () => void;
}

export interface DriverOptions {
  scene: TownScene;
  town: TownId;
  feed: TownFeed;
  /** Set when the feed is a recording: its score, its clock, its cut. */
  engine?: ReplayEngine | null;
  frame: ElectionFrame;
  colorOf(optionId: string): string;
  /** What the town is called. */
  name?: string;
  /** People of this town before the feed has named anyone. */
  roster?: () => AgentState[];
}

/** Signs, banners and the board follow the count this often at most. */
const DRESS_MS = 180;
/** It is a long way across town to the polls: voters the story will come to
 *  leave home this much earlier, and people about to talk by this much. */
const CALL_MS = 26_000;
const TALK_CALL_MS = 30_000;
/** In the morning everybody is already on their way to their first talk, or
 *  waiting there with the paper. */
const MORNING_CALL_MS = 50_000;
/** Whoever votes this soon after the page turned was up before we were. */
const DAWN_MS = 9000;
/** On a new day the first two we meet are this many px from each other. */
const UP_THE_STREET = 120;
/** A conversation that is over sooner than this is not worth walking to. */
const MURMUR_MS = 5000;
/** Where in the night the street has filled again. */
const MORNING_AT = 0.6;
/** Between one talk and the next that the same person is in. */
const NEXT_TALK_MS = 900;
/** With somebody whose mind it was, before the next talk. */
const MIND_MS = 4300;
/** A reaction to the news travels down the street one person at a time. */
const REACT_GAP_MS = 140;

/** Today's influences, as light: each in the colour of whoever spoke. */
export function threadsOf(state: WsState, colorOf: (optionId: string) => string, undecidedId: string): Thread[] {
  return heardToday(state).map((e) => {
    const stance = state.agents[e.from]?.opinion?.candidate;
    return { ...e, color: stance && stance !== undecidedId ? colorOf(stance) : null };
  });
}

type Speech = Extract<SimulationEvent, { type: "agent_speech" }>;
type MindChanged = Extract<SimulationEvent, { type: "opinion_changed" }>;

export class StageDriver {
  private readonly off: Array<() => void> = [];
  private step = -1;
  private undressed = false;
  private dressedAt = -Infinity;
  private phase: string | null = null;
  private reactions = 0;
  private celebrated = false;
  /** Threads are waiting for the lamps. */
  private gather = false;
  /** The step we are in has yet to be put on the stage. */
  private waiting = false;
  private answered = -1;
  private closing = -1;
  private sinking = -1;
  /** Voters already on their way to the polls, and people to each other:
   *  whoever it is, or the talk and whoever it is. */
  private readonly called = new Set<string>();
  /** It is night: nobody is out, and what the record moves meanwhile is seen
   *  in the morning. */
  private asleep = false;
  /** The morning already shows where everybody is after this many events. */
  private risen = -1;
  /** Everybody's last errand of a step that passes in a moment. */
  private errands: { step: number; last: Map<string, number> } = { step: -1, last: new Map() };
  /** For a town nobody has cut: what has been said, whom about, on which day. */
  private readonly told = newTold();
  private narrating: { of: WsState["agentRoster"]; cast: Cast } | null = null;
  private day: number | null = null;
  /** The talk on stage that began today. */
  private today: string | null = null;
  /** Live: talks that began while somebody in them was still on stage. */
  private readonly later = new TalkQueue<Conversation, Speech>();
  /** Live: minds the record has changed over a talk we are still listening to. */
  private minds: MindChanged[] = [];

  constructor(private readonly o: DriverOptions) {
    const { scene, feed, engine } = o;
    const colors: Record<string, string> = {};
    for (const id of [...Object.keys(o.frame.labels), o.frame.undecidedId]) colors[id] = o.colorOf(id);
    scene.setOptionColors(colors, o.frame.undecidedId);

    this.off.push(feed.onEvent((event, index) => this.play(event, index)));
    this.off.push(feed.onJump(() => this.reset()));
    if (engine) {
      engine.gate = (id) => {
        const voter = voterAt(id);
        return voter ? scene.isAtTheBox(voter) : scene.isStageReady(id);
      };
      this.off.push(() => { engine.gate = null; });
      this.off.push(engine.subscribe(() => this.follow()));
    }
    const tick = () => this.dress();
    scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
    this.off.push(() => scene.events.off(Phaser.Scenes.Events.UPDATE, tick));
    const parted = (talk: Talk) => {
      this.tellOutcome(talk);
      if (!engine) scene.time.delayedCall(NEXT_TALK_MS, () => this.goOn());
    };
    scene.events.on("parted", parted);
    this.off.push(() => scene.events.off("parted", parted));
    this.reset();
  }

  destroy(): void {
    for (const off of this.off) off();
    this.off.length = 0;
  }

  private get folk(): AgentState[] { return townsfolk(this.o.feed.state, this.o.town, this.o.roster?.()); }

  /* ── Setting the stage ────────────────────────────────────── */

  /** Match the record as it stands. No walks, no words, no flourish. */
  reset(): void {
    const { scene, feed, town, engine, frame } = this.o;
    const { state } = feed;
    const folk = this.folk;
    this.pace();
    if (!engine && state.eventCursor === 0) {
      scene.bootstrapResidents(folk);
    } else {
      scene.syncReplayState(
        peopleHere(state, town, folk).map((a) => ({ ...a, decided: this.hasVoted(a) })), positionsHere(state, town),
        { ...state.worldClock, day: state.calendar?.day ?? null, date: state.calendar?.date ?? null },
        state.weather,
      );
      if (engine && state.eventHistoryStart === 0 && !state.events.some((e) => e.type === "world_clock_tick")) scene.firstLight();
    }
    const env = townEnv(state, town, frame, folk);
    scene.applyEnvironmentState(env, folk, { animate: false });
    this.phase = env.phase;
    this.day = state.calendar?.day ?? null;
    this.undressed = false;
    this.celebrated = Boolean(state.electionResult || state.finalSummary);
    this.step = this.answered = this.closing = this.sinking = -1;
    this.waiting = false;
    this.gather = false;
    this.asleep = false;
    this.risen = -1;
    this.called.clear();
    this.later.clear();
    this.minds = [];
    if (engine) {
      this.recall(engine);
      this.joinTalk(engine);
      this.callAhead(engine, true);
      this.follow();
    }
  }

  /** What people have heard and not yet acted on, still at their shoulder. */
  private recall(engine: ReplayEngine): void {
    const { story, position } = engine.view;
    const { scene, feed } = this.o;
    for (const s of story?.steps ?? []) {
      if (s.kind !== "talk" || !s.turned || s.turnAt === undefined || s.turnAt < position) continue;
      const key = s.lines.find((l) => l.key && l.agentId !== s.turned);
      if (key && key.at < position) scene.keepWord(null, s.turned, this.stanceColor(feed.state, key.agentId), true);
    }
  }

  /** We landed inside a conversation: it is already going on. */
  private joinTalk(engine: ReplayEngine): void {
    const { timing, view } = engine;
    const placed = timing?.stepAt(view.time);
    if (placed?.step.kind !== "talk" || view.position <= placed.step.from) return;
    const talk = placed.step;
    let t = placed.start + talk.lead;
    const line = talk.lines.find((l) => { t += l.ms; return view.time < t; });
    if (!line) return;
    const { scene } = this.o;
    scene.handleConversationStarted(
      { id: talk.id, participants: talk.people, location: talk.place, topic: talk.topic },
      { staged: true, turned: talk.turned, before: talk.before, underway: true },
    );
    if (view.position > line.at) scene.showAgentSpeech(line.agentId, line.pages, Math.max(900, t - view.time), line.tone, Boolean(line.key), line.gloss);
  }

  /** Whoever the story comes to next is there when it does: people about to
   *  talk have found each other, and voters are in line. A night in between,
   *  or another scene they are needed for, comes first. When the page turns to
   *  the day itself, the first of them are nearly there. */
  private callAhead(engine: ReplayEngine, there = false): void {
    const { view: { time }, timing } = engine;
    const from = timing?.stepAt(time)?.index;
    if (!timing || from === undefined) return;
    const needed = new Set<string>();
    const dawn = timing.placed[from].step.kind === "card";
    const early = there || dawn;
    for (let i = from; i < timing.placed.length; i++) {
      const { step, start } = timing.placed[i];
      if (start - time > (early ? MORNING_CALL_MS : CALL_MS) || (step.kind === "card" && i > from)) return;
      if (step.kind === "talk") {
        const free = i > from && start - time < (early ? MORNING_CALL_MS : TALK_CALL_MS) ? step.people.filter((id) => !needed.has(id) && !this.called.has(`${step.id}|${id}`)) : [];
        if (free.length > 0 && this.o.scene.callToTalk(
          { id: step.id, participants: step.people, location: step.place, topic: step.topic },
          { free, turned: step.turned, before: step.before, within: start + step.lead - time, near: early ? UP_THE_STREET : undefined },
        )) for (const id of free) this.called.add(`${step.id}|${id}`);
        for (const id of step.people) needed.add(id);
      } else if (step.kind === "turn") needed.add(step.agentId);
      // The news finds people wherever they are, unless they have yet to set out.
      else if (step.kind === "news" && step.reaction && !early) needed.add(step.reaction.agentId);
      else if (step.kind === "vote" && step.eligible && !step.absent && (i > from || there) && !needed.has(step.agentId)
        && !this.called.has(step.agentId)
        && this.o.scene.callToPolls(step.agentId, { there: there || (dawn && start - time < DAWN_MS), within: start - time })) this.called.add(step.agentId);
    }
  }

  private stanceColor(state: WsState, agentId: string): string | null {
    const id = (state.agents[agentId] ?? state.agentRoster[agentId])?.opinion?.candidate;
    return id && id !== this.o.frame.undecidedId ? this.o.colorOf(id) : null;
  }

  /* ── Keeping time with the playhead ───────────────────────── */

  /** The stage runs at the story's speed, and holds its breath on pause. */
  private pace(): void {
    const { engine, scene } = this.o;
    if (!engine) return scene.setPace(1);
    const { playing, ended, time, speed } = engine.view;
    scene.setPace(playing ? speed : ended || time === 0 ? 1 : 0);
  }

  private follow(): void {
    const { engine, scene } = this.o;
    if (!engine) return;
    this.pace();
    const { placed, time, playing } = engine.view;
    if (placed?.step.kind === "news" && playing) this.answer(placed.step, time - placed.start, placed.index);
    if (placed?.step.kind === "count" && playing) this.close(placed.step, time - placed.start);
    if (placed?.step.kind === "turn" && playing) this.sink(placed.step, time - placed.start, placed.index);
    if (placed && playing && !this.asleep && placed.index === this.step) this.callAhead(engine);
    if (this.gather && placed && time - placed.start > 900) {
      this.gather = false;
      scene.showThreads(threadsOf(this.o.feed.state, this.o.colorOf, this.o.frame.undecidedId));
    }
    if (!placed) return;
    const { step } = placed;
    const goes = playing || time === placed.start;
    if (placed.index !== this.step) {
      // The page turned before anybody was up.
      if (this.asleep) this.morning(engine, this.step);
      this.step = placed.index;
      this.waiting = true;
      // Standing still in the middle of a scene we see whom it is about. It
      // goes on when we do.
      if (!goes && (step.kind === "turn" || step.kind === "vote")) scene.watch(step.agentId, step.ms);
    }
    if (!this.waiting || !goes) return;
    this.waiting = false;
    this.enter(placed);
  }

  /** A new step of the story: bring the camera to where it happens. */
  private enter({ step, index }: Placed): void {
    const { scene } = this.o;
    switch (step.kind) {
      case "turn": return this.lookIn(step);
      case "vote":
        this.dress(true);
        // Who has voted already when we come in is still standing about.
        if (step.eligible && !step.absent && !this.hasVoted({ id: step.agentId })) scene.castBallot(step.agentId, { lead: true, within: step.ms * VOTE_AT });
        else scene.watch(step.agentId, step.ms);
        return;
      case "pass":
        scene.widen();
        // The day's last quiet minute: what everyone took home with them.
        if (this.o.engine?.view.story?.steps[index + 1]?.kind === "card") {
          scene.letEveningFall();
          this.gather = true;
        }
        return;
      case "card":
        this.gather = false;
        scene.turnDay();
        scene.hideThreads();
        scene.widen();
        if (index > 0) this.night(index);
        return;
      case "count":
        scene.widen();
        return;
      default:
    }
  }

  /** A night goes by behind the date. People go in as the light does, and in
   *  the morning they are where the new day has them: nobody runs across town
   *  to be somewhere else tomorrow. */
  private night(index: number): void {
    const { scene, engine } = this.o;
    const placed = engine?.timing?.placed[index];
    if (!engine || !placed || reducedMotion()) return;
    this.asleep = true;
    this.called.clear();
    scene.nightfall();
    const left = placed.start + placed.step.ms * MORNING_AT - engine.view.time;
    scene.time.delayedCall(Math.max(500, left), () => { if (this.asleep && this.step === index) this.morning(engine, index); });
  }

  private morning(engine: ReplayEngine, index: number): void {
    const { scene, feed, town, roster } = this.o;
    const steps = engine.view.story?.steps ?? [];
    const next = steps[index + 1];
    const until = next?.kind === "pass" ? next.to : steps[index].to;
    const day = engine.peek(until);
    this.asleep = false;
    this.risen = until;
    // Where they will be, but not yet what they will think.
    const { agents } = feed.state;
    const at = day ?? feed.state;
    scene.wake(
      peopleHere(at, town, townsfolk(at, town, roster?.())).map((a) => ({ ...a, opinion: agents[a.id]?.opinion ?? a.opinion, decided: this.hasVoted(agents[a.id] ?? a) })),
      positionsHere(at, town),
    );
    this.callAhead(engine);
  }

  /** A neighbor answers the headline, in the words on record. */
  private answer(step: NewsStep, into: number, index: number): void {
    if (!step.reaction || this.answered === index || into < step.ms * NEWS_SHARE || into > step.ms * 0.8) return;
    this.answered = index;
    const { scene } = this.o;
    const { agentId, text, pages, gloss } = step.reaction;
    const left = step.ms - into;
    scene.watch(agentId, left);
    scene.showAgentSpeech(agentId, pages ?? pagesOf(text), left - 250, "neutral", false, gloss);
  }

  /** After the count, the last word goes to the people it was about. */
  private close(step: CountStep, into: number): void {
    const { scene } = this.o;
    let t: number = TIMES.countOpens;
    for (const [i, { agentId, text, pages, gloss, ms = pageMs(text) }] of step.closing.entries()) {
      if (into >= t && into < t + ms * 0.5 && this.closing < i) {
        this.closing = i;
        scene.watch(agentId, i === step.closing.length - 1 ? ms : ms + 1200);
        scene.showAgentSpeech(agentId, pages ?? pagesOf(text), t + ms - into - 250, "neutral", false, gloss);
      }
      t += ms;
    }
  }

  /** Before a mind changes, its reasons gather. */
  private lookIn(step: TurnStep): void {
    const { scene, feed, engine } = this.o;
    scene.watch(step.agentId, step.ms + 1200);
    if (scene.keptBy(step.agentId) > 0 || (engine?.view.position ?? 0) > step.at) return;
    for (const cause of step.because.filter((c) => c.kind !== "own").slice(0, 2)) {
      scene.keepWord(null, step.agentId, cause.agentId ? this.stanceColor(feed.state, cause.agentId) : null);
    }
  }

  /** They sink in just before the mind changes, so that the ring, the page
   *  and the river all turn at the same moment. */
  private sink(step: TurnStep, into: number, index: number): void {
    const { scene } = this.o;
    const lands = step.ms * TURN_AT;
    if (this.sinking === index || into >= lands || into < lands - scene.sinkMs(step.agentId)) return;
    this.sinking = index;
    scene.sinkIn(step.agentId);
  }

  /** The conversation the story is in, if this event belongs to it. */
  private stagedTalk(index: number): TalkStep | null {
    const placed = this.o.engine?.timing?.story ? this.o.engine.timing.stepOf(index) : null;
    return placed?.step.kind === "talk" ? placed.step : null;
  }

  /* ── Event by event ───────────────────────────────────────── */

  private play(event: SimulationEvent, index: number): void {
    const { scene, town, feed } = this.o;
    const { state } = feed;
    if (event.type === "agent_moved") {
      if (!this.asleep && index >= this.risen && this.isLastErrand(event.agent_id, index)) this.move(event);
      return;
    }
    if ("town" in event && event.town && event.town !== town) return;
    this.undressed = true;
    switch (event.type) {
      case "simulation_started":
        this.celebrated = false;
        return this.o.engine && state.eventCursor > 1 ? undefined : this.reset();
      case "round_started":
        return this.turnPage(event);
      case "conversation_started":
        return this.begin(event.conversation, index);
      case "conversation_ended":
        if (this.later.end(event.conversation_id, event.summary)) return;
        return scene.handleConversationEnded(event.conversation_id, event.summary);
      case "agent_speech":
        return this.speak(event, index);
      case "opinion_changed":
        // The record is ahead of us: nobody comes round before we have heard why.
        if (!this.o.engine && this.unheard(event.agent_id)) this.minds.push(event);
        else this.turnMind(event, index);
        return;
      case "news_injected":
        this.reactions = 0;
        if (event.towns?.length && !event.towns.includes(town)) return;
        // Every headline goes up on the board. Only the ones the story tells
        // stop the street.
        if (!this.o.engine?.timing?.story) this.tellNews(event);
        else if (this.o.engine.timing.stepOf(index)?.step.kind === "news") scene.playNewsBeat();
        return;
      case "news_reaction": {
        const r = event.reaction;
        if (r.town !== town) return;
        scene.time.delayedCall(REACT_GAP_MS * this.reactions++, () => {
          scene.reactAgent(r.agent_id, r.emotional_response as EmotionalResponse, r.impact_on_vote as VoteImpact);
        });
        return;
      }
      case "ballot_cast": {
        // Whoever the story is with, it has already sent, or will not send.
        const told = this.o.engine?.timing?.story ? this.o.engine.timing.stepOf(index)?.step : null;
        if (told?.kind === "vote" && told.agentId === event.agent_id) return;
        if (!this.hasVoted({ id: event.agent_id })) return;
        // The first ballot opens the polls.
        if (!scene.getCivicState()?.pollingOpen) this.dress(true);
        scene.castBallot(event.agent_id);
        return;
      }
      case "round_ended":
        if (event.decided_agent_ids?.length && !this.usesBallots()) scene.markDecided(event.decided_agent_ids.filter((id) => this.mayVote(id)), "stamp");
        return;
      case "cross_town_gossip":
        // Hearsay is the teller's words. The story has its own.
        if (!this.o.engine?.timing?.story && event.from_town === town) scene.handleCrossTownGossip(event);
        return;
      case "world_clock_tick":
        return scene.setWorldTime(event.hour, event.minute, { day: event.day ?? undefined, date: event.date ?? undefined });
      case "weather_changed":
        return scene.setWeather(event.weather);
      case "election_result":
        if (event.town === town) this.say(captionForCount({ clock: this.clock(), town: this.name }).title);
        return this.celebrate(event.per_town?.[town]?.winner ?? event.district?.winner ?? null);
      case "simulation_ended": {
        if (event.summary && !cameToAVote(event.summary)) return scene.playSimEndBeat();
        scene.markDecided(this.folk.filter((a) => this.hasVoted({ ...a, decided: true })).map((a) => a.id), "stamp");
        const tally = { ...(event.summary?.overall_opinions ?? {}) } as Record<string, number>;
        delete tally[this.o.frame.undecidedId];
        this.celebrate(leaderOf(tally));
        return scene.playSimEndBeat();
      }
      default:
    }
  }

  /** Hours can pass in a moment. Nobody sets out three ways in it: each of
   *  them goes where they end up. */
  private isLastErrand(agentId: string, index: number): boolean {
    const { engine } = this.o;
    const placed = engine?.timing?.story ? engine.timing.stepOf(index) : null;
    if (!engine || placed?.step.kind !== "pass") return true;
    if (this.errands.step !== placed.index) {
      const last = new Map<string, number>();
      for (let i = placed.step.from; i < placed.step.to; i++) {
        const e = engine.eventAt(i);
        if (e?.type === "agent_moved") last.set(e.agent_id, i);
      }
      this.errands = { step: placed.index, last };
    }
    return this.errands.last.get(agentId) === index;
  }

  /** How long a conversation goes on for, in playing time. */
  private lasts(conversationId: string, index: number): number {
    const { engine } = this.o;
    if (!engine?.timing) return Infinity;
    for (let i = index + 1; i < index + 1200; i++) {
      const e = engine.eventAt(i);
      if (!e) break;
      if (e.type === "conversation_ended" && e.conversation_id === conversationId) return engine.timing.timeAt(i + 1) - engine.timing.timeAt(index + 1);
    }
    return Infinity;
  }

  /** People come and go between towns with their work and their visits. */
  private move(event: Extract<SimulationEvent, { type: "agent_moved" }>): void {
    const { scene, town, feed } = this.o;
    const known = feed.state.agents[event.agent_id];
    if (event.town !== town) {
      if (scene.hasAgent(event.agent_id)) scene.departResident(event.agent_id);
      return;
    }
    const [x, y] = [event.x ?? undefined, event.y ?? undefined];
    if (scene.residents.isAt(event.agent_id, event.to_location)) return;
    if (scene.hasAgent(event.agent_id)) scene.moveAgent(event.agent_id, event.to_location, x, y);
    else if (known) scene.arriveResident(known, event.to_location, x, y);
  }

  private begin(conversation: Conversation, index: number): void {
    const { scene, engine, feed } = this.o;
    const { town } = conversation;
    if (town && town !== this.o.town) return;
    if (!engine?.timing?.story) {
      // Whoever has a story of their own gets the stage before their neighbors.
      const voices = conversation.participants.some((id) => feed.state.agentRoster[id]?.tier !== "neighbor");
      const now = scene.staging.staged();
      if (!engine && voices && now && conversation.participants.some((id) => now.people.includes(id) || now.listeners.includes(id))) {
        return this.later.hold(conversation);
      }
      const staged = voices && !now;
      scene.handleConversationStarted(conversation, { staged });
      if (staged) this.tellWhy(conversation);
      return;
    }
    const talk = this.stagedTalk(index);
    if (talk?.id === conversation.id) {
      scene.handleConversationStarted(conversation, { staged: true, turned: talk.turned, before: talk.before, within: talk.lead });
    } else if (!this.asleep && index >= this.risen) {
      scene.handleConversationStarted(conversation, { staged: false, brief: this.lasts(conversation.id, index) < MURMUR_MS });
    }
  }

  /** Somebody whose talk is still going on, or has yet to be heard. */
  private unheard(agentId: string): boolean {
    return this.o.scene.staging.talkOf(agentId)?.kind === "staged" || this.later.awaits((talk) => talk.participants.includes(agentId));
  }

  /** What came of the talk we have just heard, one mind at a time, and then
   *  the next talk, if somebody in this one was wanted in another. */
  private goOn(): void {
    const { scene } = this.o;
    if (scene.staging.hasStaged()) return;
    for (let i = this.minds.findIndex((m) => !this.unheard(m.agent_id)); i >= 0; i = this.minds.findIndex((m) => !this.unheard(m.agent_id))) {
      const [mind] = this.minds.splice(i, 1);
      if (this.turnMind(mind)) return void scene.time.delayedCall(MIND_MS, () => this.goOn());
    }
    const next = this.later.next();
    if (!next) return;
    scene.handleConversationStarted(next.talk, { staged: true });
    if (!scene.staging.get(next.talk.id)) return this.goOn();
    this.tellWhy(next.talk);
    for (const e of next.lines) scene.showAgentSpeech(e.agent_id, pagesOf(e.text), undefined, e.sentiment ?? "neutral");
    if (next.ended) scene.handleConversationEnded(next.talk.id, next.outcome);
  }

  private speak(event: Speech, index: number): void {
    const { scene, engine, feed } = this.o;
    if (!engine?.timing?.story) {
      if (this.later.line(event.conversation_id, event)) return;
      // Said in another talk than the one we are hearing them in.
      const at = scene.staging.talkOf(event.agent_id);
      if (event.conversation_id && at?.id !== event.conversation_id) return;
      scene.showAgentSpeech(event.agent_id, pagesOf(event.text), undefined, event.sentiment ?? "neutral");
      return;
    }
    const cut = engine.timing.lineAt(index);
    if (!cut) {
      // Not in the cut: whoever is murmuring opens their mouth, no words.
      if (scene.staging.talkOf(event.agent_id)?.kind === "murmur") scene.staging.line(event.agent_id, [event.text]);
      return;
    }
    const { line, talk, last } = cut;
    scene.showAgentSpeech(line.agentId, line.pages, line.ms - 210, line.tone, last, line.gloss);
    if (line.gesture) scene.playGesture(line.agentId, line.gesture);
    if (line.key && talk.turned && talk.turned !== line.agentId) {
      const color = this.stanceColor(feed.state, line.agentId);
      const to = talk.turned;
      scene.time.delayedCall(line.ms * 0.62, () => scene.keepWord(line.agentId, to, color));
    }
  }

  /* ── Telling it, when nobody has cut it ───────────────────── */

  private get name(): string { return this.o.name ?? this.o.town; }

  /** Everyone and everything by the name the narrator uses. */
  private get cast(): Cast {
    const { feed, frame, roster } = this.o;
    const of = feed.state.agentRoster;
    if (this.narrating?.of !== of) {
      const people = Object.values(of);
      this.narrating = {
        of,
        cast: castOf({ roster: people.length > 0 ? people : roster?.() ?? [], options: Object.entries(frame.labels).map(([id, label]) => ({ id, label })), undecidedId: frame.undecidedId }),
      };
    }
    return this.narrating.cast;
  }

  private clock(): string {
    const { hour, minute } = this.o.feed.state.worldClock;
    return `${hour}:${String(minute).padStart(2, "0")}`;
  }

  private say(text: string | undefined, still?: () => boolean): void {
    if (text && text.length <= CAPTION_MAX) this.o.scene.sayings.say({ kind: "narration", text }, { ms: captionMs(text), while: still });
  }

  /** Why these two are talking, until one of them says something. */
  private tellWhy(c: Conversation): void {
    const { scene, feed } = this.o;
    const known = c.why?.text ?? captionForTalk({
      id: c.id, people: c.participants, place: c.location, topic: c.matter?.label ?? c.topic,
      stances: Object.fromEntries(c.participants.flatMap((id) => { const o = feed.state.agents[id]?.opinion?.candidate; return o ? [[id, o]] : []; })),
    }, this.cast, this.told).setup;
    this.today = c.id;
    this.say(known, () => { const talk = scene.staging.get(c.id); return Boolean(talk) && !scene.staging.hasSpoken(c.id); });
  }

  /** Somebody stands somewhere else now. True if we stopped to tell it. */
  private turnMind(event: MindChanged, index?: number): boolean {
    const { scene, engine } = this.o;
    const story = engine?.timing?.story;
    const told = !story || (index !== undefined && engine?.timing?.stepOf(index)?.step.kind === "turn");
    const kind = scene.updateAgentOpinion(event.agent_id, event.new_opinion, event.old_opinion ?? null, told);
    // Without a story to say which changes matter, a real change of mind does,
    // though not over the heads of people who are talking.
    if (story || (kind !== "flip" && kind !== "settle") || scene.staging.hasStaged()) return false;
    return this.tellChange(event);
  }

  /** How it went. Older records keep people's private notes there instead. */
  private tellOutcome(talk: Talk): void {
    if (this.o.engine?.timing?.story || !talk.outcome || talk.outcome.includes(";") || talk.id !== this.today) return;
    this.say(talk.outcome);
  }

  private tellChange(event: MindChanged): boolean {
    const { scene } = this.o;
    const body = scene.agentSprites.get(event.agent_id);
    if (!body || body.isIndoors()) return false;
    const was = event.old_opinion?.candidate ?? this.o.frame.undecidedId;
    const { after } = captionForTurn({
      id: event.agent_id + this.o.feed.state.eventCursor, agentId: event.agent_id, was, now: event.new_opinion.candidate,
      confidence: event.new_opinion.confidence, cites: (event.influences?.length ?? 0) > 0,
    }, this.cast, this.told);
    scene.playOpinionShiftBeat(event.agent_id);
    this.say(after);
    return true;
  }

  private tellNews(event: Extract<SimulationEvent, { type: "news_injected" }>): void {
    const { scene } = this.o;
    scene.playNewsBeat();
    const { title } = captionForNews({ id: event.news_id ?? event.headline, town: this.name, beat: this.o.feed.state.calendar?.beat }, this.told);
    scene.sayings.say({ kind: "paper", text: event.headline, line: title }, { ms: captionMs(event.headline) + 1400 });
  }

  /** The calendar turns: the date, and what a neighbor would mention. */
  private turnPage(event: Extract<SimulationEvent, { type: "round_started" }>): void {
    const { scene, feed, frame, engine } = this.o;
    const day = event.day ?? null;
    if (engine?.timing?.story || day === null || day === this.day) return;
    this.day = day;
    const { state } = feed;
    const plan = planOf(state, frame);
    const vote = plan.find((r) => roundDecides(plan, r.round));
    const undecided = this.folk.filter((a) => (state.agents[a.id] ?? a).opinion?.candidate === frame.undecidedId).length;
    const { title, line } = captionForDay({
      day, date: event.date ?? null, label: event.label, undecided, town: this.name,
      left: event.date && vote?.date ? daysBetween(event.date, vote.date) : null,
    }, this.told);
    // Yesterday's talk ends with whoever is speaking, and what came of it is so.
    this.today = null;
    this.later.clear();
    for (const m of this.minds.splice(0)) scene.updateAgentOpinion(m.agent_id, m.new_opinion, m.old_opinion ?? null);
    scene.staging.wrapUp();
    scene.turnDay();
    scene.sayings.say({ kind: "card", text: title, line }, { ms: TIMES.card });
  }

  private celebrate(winner: string | null): void {
    if (!winner || this.celebrated) return;
    this.celebrated = true;
    this.o.scene.time.delayedCall(600, () => this.o.scene.celebrateResults(winner));
  }

  /** A story can have residents who are not voters. The record may still
   *  carry a ballot for them; the town never shows them at the box. */
  private mayVote(agentId: string): boolean {
    const { feed: { state }, engine } = this.o;
    return (state.agents[agentId] ?? state.agentRoster[agentId])?.can_vote !== false && !engine?.view.cannotVote.includes(agentId);
  }

  private hasVoted(who: { id: string; decided?: boolean }): boolean {
    return hasVoted({ ...who, can_vote: this.mayVote(who.id) }, this.o.feed.state.ballots);
  }

  private usesBallots(): boolean {
    return Object.keys(this.o.feed.state.ballots).length > 0;
  }

  /* ── The election in the street ───────────────────────────── */

  /** Signs, banners, the board and the polls follow the state. */
  private dress(now = false): void {
    const { scene, feed, town, frame } = this.o;
    const at = performance.now();
    if (!now && (!this.undressed || at - this.dressedAt < DRESS_MS)) return;
    this.undressed = false;
    this.dressedAt = at;
    const { state } = feed;
    const folk = this.folk;
    const env = townEnv(state, town, frame, folk);
    scene.applyEnvironmentState(env, folk, { animate: true });
    const before = this.phase;
    this.phase = env.phase;
    // Recordings from before ballots were events: the town votes together.
    if (before !== null && before !== "decide" && env.phase === "decide" && !this.usesBallots() && !this.o.engine?.timing?.story
      && roundDecides(planOf(state, frame), env.round)) {
      scene.startBallotProcession([...folk]
        .filter((a) => this.mayVote(a.id))
        .sort((a, b) => (b.opinion?.confidence ?? 0) - (a.opinion?.confidence ?? 0) || a.id.localeCompare(b.id))
        .map((a) => a.id));
    }
  }
}
