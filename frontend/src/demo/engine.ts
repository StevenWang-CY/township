/**
 * ReplayEngine — a recording, played.
 *
 * Holds the recording as it arrives (day one first, the rest while you
 * watch), runs the current town's score, and hands every event to whoever
 * draws the town the moment it happens. React only hears about it a few
 * times a second. The state at any position is a pure reduction of the
 * events before it, so seeking is instant and exact.
 */
import { initialState, replayReducer, type WsState } from "../hooks/useWebSocket";
import { chaptersByDay, type DayChapter } from "../lib/calendar";
import type { TownStory } from "../lib/story/types";
import type { SimulationEvent } from "../types/messages";
import type { FeedChunk, FeedIndex } from "./feedFormat";
import type { DemoSpeed } from "./pacing";
import { Score, type Caption, type Placed } from "./score";
import { noteCheckpoint, seekState } from "./seek";

export type PlayMode = "story" | "record";

export interface EngineView {
  ready: boolean;
  error: string | null;
  playing: boolean;
  ended: boolean;
  /** Waiting for more of the recording to arrive. */
  buffering: boolean;
  speed: DemoSpeed;
  /** Events that have happened, of `duration`. */
  position: number;
  duration: number;
  /** Where we are in playing time, and how long there is. */
  time: number;
  ms: number;
  mode: PlayMode;
  town: string | null;
  story: TownStory | null;
  /** Whose town a title page can be set for, and from what: here before there
   *  is anything to play. Without a story it is set from the scenario. */
  cover: { town: string; story: TownStory | null } | null;
  placed: Placed | null;
  caption: Caption | null;
  chapters: DayChapter[];
  /** First spoken line in the recording, or -1. */
  talkIndex: number;
  /** Residents whose own stories give them no vote. */
  cannotVote: readonly string[];
  /** Everything the reducer knows at `position`. */
  ws: WsState;
}

export interface EngineSource {
  json<T>(file: string): Promise<T>;
}

/** Longest the story waits for someone still walking up. */
const PATIENCE_MS = 6500;
/** How often React is told, when nothing important changed. */
const PUBLISH_MS = 110;
/** Tries before we admit that a day is not coming, and the longest wait between them. */
const LOST_AFTER = 3;
const ASK_AGAIN_MS = 15_000;
/** A record without a story opens this close to its first line. */
const LEAD_MS = 4000;

export class ReplayEngine {
  state: WsState = initialState;
  view: EngineView = {
    ready: false, error: null, playing: false, ended: false, buffering: false, speed: 1, position: 0, duration: 0,
    time: 0, ms: 0, mode: "story", town: null, story: null, cover: null, placed: null, caption: null, chapters: [], talkIndex: -1,
    cannotVote: [], ws: initialState,
  };
  /** Is the stage ready for this conversation's first line? */
  gate: ((id: string) => boolean) | null = null;
  private held = false;

  private events: SimulationEvent[] = [];
  private total = 0;
  private index: FeedIndex | null = null;
  private roster: WsState["agentRoster"] = {};
  /** The day and the hour the record opens on. */
  private opensAt: Pick<WsState, "calendar" | "worldClock"> | null = null;
  private score: Score | null = null;
  /** Each town's cut, here or on its way. */
  private readonly stories = new Map<string, Promise<TownStory | null>>();
  private readonly checkpoints = new Map<number, WsState>();
  private readonly arriving = new Map<number, Promise<FeedChunk>>();
  private position = 0;
  private t = 0;
  private playing = false;
  private waited = 0;
  /** Somewhere asked for that has not arrived yet. */
  private wanted: { position: number; time?: number } | null = null;
  /** The town last asked for, whoever's story arrives first. */
  private asked: { town: string | null } | null = null;
  private stale = 0;
  private closed = false;
  private published: WsState = initialState;
  private lastState: WsState | null = null;
  private readonly subscribers = new Set<() => void>();
  private readonly watchers = new Set<(event: SimulationEvent, index: number) => void>();
  private readonly jumpers = new Set<() => void>();

  constructor(private readonly source: EngineSource, private readonly base: string) {}

  /* ── Listening ────────────────────────────────────────────── */

  /** React: something worth rendering changed. */
  subscribe = (fn: () => void): (() => void) => {
    this.subscribers.add(fn);
    return () => { this.subscribers.delete(fn); };
  };

  /** The stage: an event happened just now, in playback. */
  onEvent(fn: (event: SimulationEvent, index: number) => void): () => void {
    this.watchers.add(fn);
    return () => { this.watchers.delete(fn); };
  }

  /** The stage: we are somewhere else now; match it silently. */
  onJump(fn: () => void): () => void {
    this.jumpers.add(fn);
    return () => { this.jumpers.delete(fn); };
  }

  private publish(patch: Partial<EngineView> = {}): void {
    if (this.closed) return;
    this.look(patch);
    this.stale = 0;
    for (const fn of this.subscribers) fn();
  }

  /** Somewhere else now. The view is brought there first: the stage reads it
   *  to set itself again. */
  private land(patch: Partial<EngineView> = {}): void {
    if (this.closed) return;
    this.look(patch);
    for (const fn of this.jumpers) fn();
    this.publish();
  }

  /** Bring the view up to where the playhead stands. */
  private look(patch: Partial<EngineView>): void {
    const placed = this.score?.story ? this.score.stepAt(this.t) : null;
    const caption = this.score?.captionAt(this.t) ?? null;
    this.view = {
      ...this.view,
      position: this.position, time: this.t, ms: this.score?.ms ?? 0, playing: this.playing,
      placed: placed?.index === this.view.placed?.index && this.view.story === this.score?.story ? this.view.placed : placed,
      caption: caption?.id === this.view.caption?.id ? this.view.caption : caption,
      ended: this.total > 0 && this.position >= this.total,
      ...patch,
    };
    // The recording is the connection, and its cast is known before anyone
    // has walked on: towns and maps are right from the first frame. So are
    // the day and the hour, before the first thing happens.
    const { ready } = this.view;
    if (this.view.ws !== this.published || this.lastState !== this.state || this.published.connected !== ready) {
      this.lastState = this.state;
      this.published = { ...this.state, connected: ready, agentRoster: this.roster, ...(this.position === 0 ? this.opensAt : null) };
      this.view.ws = this.published;
    }
  }

  /* ── Loading ──────────────────────────────────────────────── */

  /** Fetch enough to begin: the index, the first day, this town's story. */
  async open(town: string | null, autoplay: boolean): Promise<void> {
    try {
      const index = await this.source.json<FeedIndex>(`${this.base}.index.json`).catch(() => null);
      if (this.closed) return;
      if (index?.chunks?.length) await this.openChunks(index, town);
      else await this.openWhole(town);
      if (this.closed) return;
      if (this.events.length === 0) throw new Error("feed has no events");
      const tick = this.events.findIndex((e) => e.type === "world_clock_tick");
      if (tick >= 0) {
        const { calendar, worldClock } = seekState(this.events, tick + 1, new Map());
        this.opensAt = { calendar, worldClock };
      }
      // Whoever is looking may have gone on to another town by now.
      while (!this.closed && !(await this.setTown(this.asked ? this.asked.town : town, { silent: true })));
      if (this.closed) return;
      if (!this.score?.story) this.t = this.coldOpen();
      this.position = 0;
      this.jumpTo(this.score?.positionAt(this.t) ?? 0, this.t);
      this.playing = autoplay;
      this.publish({ ready: true, duration: this.total, chapters: this.chapters() });
      void this.loadRest();
    } catch (e) {
      if (!this.closed) this.publish({ error: e instanceof Error ? e.message : String(e), ready: false });
    }
  }

  private async openWhole(_town: string | null): Promise<void> {
    const whole = await this.source.json<{ events?: SimulationEvent[] }>(`${this.base}.json`);
    this.events = Array.isArray(whole.events) ? whole.events : [];
    this.total = this.events.length;
    const started = this.events.find((e) => e.type === "simulation_started");
    if (started?.type === "simulation_started") this.roster = Object.fromEntries(started.agents.map((a) => [a.id, a]));
    this.view = { ...this.view, talkIndex: this.events.findIndex((e) => e.type === "agent_speech") };
  }

  private async openChunks(index: FeedIndex, town: string | null): Promise<void> {
    this.index = index;
    this.total = index.events;
    this.roster = Object.fromEntries(index.roster.map((a) => [a.id, a]));
    this.view = { ...this.view, talkIndex: index.firstLine, cannotVote: index.cannotVote ?? [] };
    if (town) void this.storyFor(town).then((story) => { if (story && !this.view.cover) this.publish({ cover: { town, story } }); });
    await this.loadChunk(0);
  }

  private async loadChunk(i: number): Promise<void> {
    const chunk = this.index?.chunks[i];
    if (!chunk || this.events.length !== chunk.from) return;
    const events = await this.fetchChunk(i, chunk.file);
    this.arriving.delete(i);
    if (this.closed || this.events.length !== chunk.from) return;
    if (events.length !== chunk.to - chunk.from) throw new Error(`${chunk.file} is incomplete`);
    this.events.push(...events);
  }

  private fetchChunk(i: number, file: string): Promise<FeedChunk> {
    const known = this.arriving.get(i);
    if (known) return known;
    const coming = this.source.json<FeedChunk>(file);
    this.arriving.set(i, coming);
    // A day that failed is asked for again, not remembered as failed.
    coming.catch(() => this.arriving.delete(i));
    return coming;
  }

  private async loadRest(): Promise<void> {
    const { index } = this;
    if (!index) return;
    for (let i = 1; i < index.chunks.length && !this.closed; i++) {
      for (let attempt = 0; ; attempt++) {
        try {
          await this.loadChunk(i);
          break;
        } catch (e) {
          // The line is down. Say so, and keep asking: it comes back.
          if (attempt === LOST_AFTER) this.publish({ error: e instanceof Error ? e.message : String(e) });
          await new Promise((r) => setTimeout(r, Math.min(ASK_AGAIN_MS, 800 * 2 ** attempt)));
        }
      }
      if (this.view.error) this.publish({ error: null });
      if (this.wanted && this.events.length >= this.wanted.position) this.jumpTo(this.wanted.position, this.wanted.time);
      // Nothing is waiting: let the picture have the main thread.
      if (this.wanted === null) await new Promise((r) => setTimeout(r, 60));
    }
    if (this.closed) return;
    this.publish({ chapters: this.chapters() });
    // A story lost on the way is worth asking for once more.
    const { town, mode } = this.view;
    if (town && mode === "story" && index.stories?.[town] && !this.stories.has(town)) await this.setTown(town);
  }

  private chapters(): DayChapter[] {
    if (this.events.length >= this.total) return chaptersByDay(this.events);
    // The days still on their way are named by the index alone.
    const known = chaptersByDay(this.events);
    const rest = (this.index?.chunks ?? []).filter((c) => c.from >= this.events.length && c.day !== null);
    return [...known, ...rest.map((c) => ({
      kind: "day" as const, round: -1, index: c.from, day: c.day, dayIndex: c.day, date: c.date, weekday: null, label: null, hour: null, minute: null,
    } as DayChapter))];
  }

  private async storyFor(town: string): Promise<TownStory | null> {
    const known = this.stories.get(town);
    if (known) return known;
    const file = this.index?.stories?.[town];
    if (!file) return null;
    const coming = this.source.json<TownStory>(file).then(
      // A cut made from another recording would put words in the wrong mouths.
      (story) => (story?.version === 1 && story.events === this.total ? story : null),
      // A story that did not come is asked for again, not remembered as missing.
      () => { this.stories.delete(town); return null; },
    );
    this.stories.set(town, coming);
    return coming;
  }

  /** Every town's cut, for whoever shows the whole district. */
  async allStories(): Promise<Record<string, TownStory | null>> {
    const towns = Object.keys(this.index?.stories ?? {});
    return Object.fromEntries(await Promise.all(towns.map(async (town) => [town, await this.storyFor(town)] as const)));
  }

  /** Follow another town (or none). The moment stays the same. False when
   *  another town was asked for before this one was here. */
  async setTown(town: string | null, opts: { silent?: boolean } = {}): Promise<boolean> {
    const asked = (this.asked = { town });
    const story = town && this.view.mode === "story" ? await this.storyFor(town) : null;
    if (this.closed || this.asked !== asked) return false;
    this.score = story ? Score.of(story) : this.plainScore();
    this.t = this.score.timeAt(this.position);
    // A moment asked for in the old timing means nothing in the new one.
    if (this.wanted) this.wanted = { position: this.wanted.position };
    this.waited = 0;
    this.view = { ...this.view, town, story, cover: town ? { town, story } : null, placed: null, caption: null };
    if (!opts.silent) this.land();
    return true;
  }

  /** The town's story, or every event at its own pace. */
  async setMode(mode: PlayMode): Promise<void> {
    if (mode === this.view.mode) return;
    this.view = { ...this.view, mode };
    await this.setTown(this.asked ? this.asked.town : this.view.town);
  }

  private plainScore(): Score {
    // Until it is all here, pace what has arrived; it is rebuilt as it grows.
    return Score.plain(this.events);
  }

  private coldOpen(): number {
    const first = this.view.talkIndex;
    return first > 0 && this.score ? Math.max(0, this.score.timeAt(first) - LEAD_MS) : 0;
  }

  /* ── Playing ──────────────────────────────────────────────── */

  play(): void {
    if (this.events.length === 0) return;
    if (this.position >= this.total) this.jumpTo(0, 0);
    this.playing = true;
    this.publish();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.publish();
  }

  /** An intermission: the playhead waits, and everything else goes on. */
  hold(on: boolean): void { this.held = on; }

  setSpeed(speed: DemoSpeed): void { this.publish({ speed }); }

  /** Advance by `ms` of real time. Called once per animation frame. */
  advance(ms: number): void {
    const { score } = this;
    if (!score || !this.playing || this.held || this.wanted !== null) return;
    // A plain score grows with the recording it paces.
    if (!score.story && score.events < this.events.length) {
      this.score = this.plainScore();
      this.t = Math.max(this.t, this.score.timeAt(this.position));
    }
    const now = this.score as Score;
    const from = this.t;
    let to = from + ms * this.view.speed;
    const gate = this.gate ? now.gateBetween(this.t, to) : null;
    if (gate && this.gate && !this.gate(gate.id) && this.waited < PATIENCE_MS) {
      this.waited += ms;
      to = gate.t - 0.01;
    } else if (gate) this.waited = 0;

    // A plain score ends where the recording has got to, not where it ends.
    const short = !now.story && to > now.ms && this.events.length < this.total;
    if (short) to = now.ms;
    const goal = Math.max(this.position, now.positionAt(to));
    const have = Math.min(goal, this.events.length);
    this.t = to;
    for (let i = this.position; i < have; i++) this.apply(i);
    const buffering = short || have < goal;
    // The next day is late: stand still at the end of this one.
    if (have < goal) this.t = Math.max(from, Math.min(to, now.timeAt(have)));
    if (this.position >= this.total && to >= now.ms) {
      this.playing = false;
      this.t = now.ms;
      return this.publish();
    }

    this.stale += ms;
    const caption = now.captionAt(this.t);
    const placed = now.story ? now.stepAt(this.t) : null;
    if (this.stale >= PUBLISH_MS || caption?.id !== this.view.caption?.id || placed?.index !== this.view.placed?.index || buffering !== this.view.buffering) {
      this.publish({ buffering });
    }
  }

  private apply(i: number): void {
    const event = this.events[i];
    this.state = replayReducer(this.state, { type: "EVENT", payload: event });
    this.position = i + 1;
    noteCheckpoint(this.checkpoints, this.position, this.state);
    for (const fn of this.watchers) fn(event, i);
  }

  /* ── Going elsewhere ──────────────────────────────────────── */

  private jumpTo(position: number, time?: number): void {
    const target = Math.max(0, Math.min(this.total, Math.floor(position)));
    if (target > this.events.length) {
      this.wanted = { position: target, time };
      // Every day between here and there is needed: send for them together.
      this.index?.chunks.forEach((c, i) => { if (c.from >= this.events.length && c.from < target) void this.fetchChunk(i, c.file); });
      return this.publish({ buffering: true });
    }
    this.wanted = null;
    this.waited = 0;
    this.position = target;
    this.state = seekState(this.events, target, this.checkpoints);
    this.t = time ?? this.score?.timeAt(target) ?? 0;
    this.land({ buffering: false });
  }

  /** Stand where exactly `position` events have happened. */
  seekTo(position: number): void { this.jumpTo(position); }

  /** Stand at a moment of playing time. */
  seekToTime(t: number): void {
    if (!this.score) return;
    const at = Math.max(0, Math.min(this.score.ms, t));
    this.jumpTo(this.score.positionAt(at), at);
  }

  /** The start of a step, a breath before anything in it happens. */
  seekToStep(index: number): void {
    const p = this.score?.placed[index];
    if (p) this.jumpTo(p.step.from, p.start);
  }

  /** The timing in force, for anyone laying out a timeline. */
  get timing(): Score | null { return this.score; }
  get agentRoster(): WsState["agentRoster"] { return this.roster; }
  eventAt(i: number): SimulationEvent | undefined { return this.events[i]; }

  /** The record as it will stand when `position` events have happened, or null
   *  while they are still on their way. */
  peek(position: number): WsState | null {
    if (position > this.events.length) return null;
    if (position < this.position) return seekState(this.events, position, this.checkpoints);
    let { state } = this;
    for (let i = this.position; i < position; i++) state = replayReducer(state, { type: "EVENT", payload: this.events[i] });
    return state;
  }

  close(): void {
    this.closed = true;
    this.playing = false;
    this.subscribers.clear();
    this.watchers.clear();
    this.jumpers.clear();
  }
}
