/**
 * Staging — every conversation in town, played by people.
 *
 * The record says who talks and what they say. This module makes it read:
 * people walk up, catch each other's eye, settle at the distance their
 * history suggests, take turns with real gaps, look away before a hard
 * sentence and nod after an easy one. When it ends they step back, and
 * whoever was moved by it stays where they are for a moment.
 *
 * A talk is either staged (its words are heard, one voice at a time) or a
 * murmur: the same bodies doing the same thing with no words, close enough
 * to overhear if a visitor asks. Nobody speaks before everyone has arrived,
 * so whoever the story comes to next finds each other a little early, and is
 * already talking when we get there.
 */
import { fnv1a } from "../../lib/hash";
import type { AgentSprite, BubbleSentiment } from "../AgentSprite";
import { reducedMotion } from "../../lib/motion";
import { facingOf } from "../people/gait";
import { SpeechBoard, readingTime } from "../people/speech";
import { stageNow } from "./clock";
import { affinity, afterLine, earshot, fit, gapFor, ring, type Place, type Pt } from "./formation";

export type TalkKind = "staged" | "murmur";

export interface TalkSpec {
  id?: string;
  participants: string[];
  location?: string;
  topic?: string;
  /** Whose mind this talk will change: they face the viewer and linger. */
  turned?: string;
  /** How often these people have already talked. */
  before?: number;
  /** Milliseconds until the first line is due. */
  within?: number;
  /** Residents already here who may stop to listen. */
  listeners?: string[];
  /** We walked in on it: everyone is in place and it is under way. */
  underway?: boolean;
  /** The story comes to them before long. Until then it is a murmur, on the
   *  ground where it will be heard. */
  coming?: boolean;
  /** Of those, whoever can set off already. The others come when they are
   *  asked again. Everybody, when it does not say. */
  free?: readonly string[];
  /** Over almost before it began: only for people already side by side. */
  brief?: boolean;
}

export interface StagingHost {
  scene: Phaser.Scene;
  body(id: string): AgentSprite | undefined;
  /** Middles of free ground for them at the place, the best first. */
  meetingPoints(ids: string[], location: string | undefined, near: Pt, kind: TalkKind): Pt[];
  /** May someone stand here for a talk? */
  standable(x: number, y: number): boolean;
  /** Is anybody else standing here, or on their way here? */
  occupied(x: number, y: number, clearance: number, except: AgentSprite): boolean;
  /** Hold (or give back) the ground a talk occupies. */
  claim(id: string, agentId: string, at: Pt): void;
  release(agentId: string): void;
  /** Back to wherever their day has them. */
  goHome(agentId: string): void;
  bond(a: string, b: string): { agree: boolean; opposed: boolean };
  /** The camera's cues. */
  onGathering?(talk: Talk): void;
  onSettled?(talk: Talk): void;
  onVoice?(talk: Talk, agentId: string, last: boolean): void;
  onParted?(talk: Talk): void;
}

export interface Talk {
  id: string;
  kind: TalkKind;
  people: string[];
  listeners: string[];
  mid: Pt;
  topic?: string;
  turned?: string;
  /** How it went, once it is over and the record says. */
  outcome?: string;
  /** Lines heard so far. */
  said: number;
  settled: boolean;
  /** The story has not got to them yet. */
  coming: boolean;
  /** Scene time everyone was in place and ready to begin. */
  readyAt: number;
}

interface Voice { agentId: string; pages: string[]; gloss?: string[]; tone: BubbleSentiment; holdMs?: number; last: boolean }

interface Live extends Talk {
  places: Map<string, Place>;
  arrived: Set<string>;
  warmth: number;
  waiting: Voice[];
  /** When the current voice falls silent. */
  busyUntil: number;
  speaker?: string;
  ending?: boolean;
  timers: Phaser.Time.TimerEvent[];
  murmurAt: number;
}

/** People who still have not arrived after this long are spoken without,
 *  unless we can see them coming. Nobody waits for longer than `LAST_CALL_MS`. */
const PATIENCE_MS = 9000;
const LAST_CALL_MS = 20_000;
/** Somebody is late: after this long we stop watching the street, and wait
 *  with whoever is there. */
const LATE_MS = 2000;
/** Near enough to have a word without going anywhere. */
const AT_HAND = 72;
const SETTLE_MS = 460;

export class Staging {
  private readonly talks = new Map<string, Live>();
  private readonly of = new Map<string, string>();
  private loose: Phaser.Time.TimerEvent[] = [];
  private readonly board: SpeechBoard;

  constructor(private readonly host: StagingHost) {
    this.board = SpeechBoard.of(host.scene);
  }

  /* ── Questions ────────────────────────────────────────────── */

  get(id: string): Talk | undefined { return this.talks.get(id); }
  talkOf(agentId: string): Talk | undefined { return this.talks.get(this.of.get(agentId) ?? ""); }
  inConversation(agentId: string): boolean { return this.of.has(agentId); }
  /** Is this somebody the story is with, or on its way to? */
  isAwaited(agentId: string): boolean {
    const t = this.talkOf(agentId);
    return t !== undefined && (t.kind === "staged" || t.coming);
  }
  /** Are these two standing close because they are talking? */
  together(a: string, b: string): boolean {
    const t = this.of.get(a);
    return t !== undefined && t === this.of.get(b);
  }
  all(): Talk[] { return [...this.talks.values()]; }
  staged(): Talk | undefined { return this.all().find((t) => t.kind === "staged"); }
  hasStaged(): boolean { return this.staged() !== undefined; }

  /** Has anyone said anything yet? */
  hasSpoken(id: string): boolean { return Boolean(this.talks.get(id)?.speaker); }

  /** The playhead waits while people are still walking up. */
  isReady(id?: string): boolean {
    const t = id ? this.talks.get(id) : (this.staged() as Live | undefined);
    return !t || t.settled;
  }

  /* ── Beginning ────────────────────────────────────────────── */

  begin(spec: TalkSpec, kind: TalkKind): Talk | null {
    const ids = [...new Set(spec.participants)];
    const bodies = ids.map((id) => this.host.body(id)).filter((b): b is AgentSprite => Boolean(b?.active));
    if (bodies.length < 2) return null;
    const id = spec.id ?? `talk:${bodies.map((b) => b.agentId).sort().join("+")}`;
    const known = this.talks.get(id);
    if (known) {
      if (known.coming && kind === "staged") this.arriveAt(known, spec);
      else if (known.coming) this.send(known, spec);
      return known;
    }
    const asked = bodies.filter((b) => spec.free?.includes(b.agentId) ?? true);
    // Small talk does not take anybody from a scene.
    if (kind === "murmur" && asked.some((b) => this.isAwaited(b.agentId))) return null;
    if (spec.brief && !this.atHand(bodies)) return null;
    // Nobody is in two conversations. The new one cuts the old one off.
    for (const b of asked) this.leave(b);
    // West to east as they already stand: short walks, no crossing paths.
    bodies.sort((a, b) => a.x - b.x || a.agentId.localeCompare(b.agentId));
    const near = {
      x: bodies.reduce((s, b) => s + b.x, 0) / bodies.length,
      y: bodies.reduce((s, b) => s + b.y, 0) / bodies.length,
    };
    const people = bodies.map((b) => b.agentId);
    const bonds = people.slice(1).map((p) => this.host.bond(people[0], p));
    const opposed = bonds.some((b) => b.opposed);
    const warmth = affinity({ agree: bonds.every((b) => b.agree), opposed, before: spec.before });
    const layout = ring(people.length, gapFor(warmth), {
      contest: opposed && people.length === 2,
      turned: spec.turned ? people.indexOf(spec.turned) : 1,
    });
    // The best place there that has room for all of them.
    const mids = spec.brief ? [near] : this.host.meetingPoints(people, spec.location, near, spec.coming ? "staged" : kind);
    let mid = mids[0];
    let placed: Place[] | null = null;
    for (const at of mids) {
      placed = spec.brief
        ? bodies.map((b) => ({ x: b.x, y: b.y, facing: facingOf(near.x - b.x, near.y - b.y, b.currentDirection) }))
        : fit(at, layout, (x, y) => this.host.standable(x, y));
      if (placed) { mid = at; break; }
    }
    placed ??= layout.map((p) => ({ x: mid.x + p.x, y: mid.y + p.y, facing: p.facing }));
    const talk: Live = {
      id, kind, people, listeners: [], mid, topic: spec.topic, turned: spec.turned, said: 0, settled: false, coming: Boolean(spec.coming), readyAt: Infinity,
      places: new Map(), arrived: new Set(), warmth, waiting: [], busyUntil: 0, timers: [], murmurAt: 0,
    };
    people.forEach((p, i) => { if (placed) talk.places.set(p, placed[i]); });
    this.talks.set(id, talk);
    if (talk.coming) {
      this.send(talk, spec);
      return talk;
    }
    for (const b of bodies) this.join(talk, b);
    if (spec.underway) {
      for (const b of bodies) {
        const place = talk.places.get(b.agentId) as Place;
        b.stopAt(place.x, place.y);
        b.setActivity("talking");
        talk.arrived.add(b.agentId);
      }
      this.settle(talk);
      return talk;
    }
    for (const b of bodies) this.walkUp(talk, b, spec.within);
    if (kind === "staged") this.gatherListeners(talk, spec.listeners ?? []);
    this.expect(talk);
    return talk;
  }

  /* ── Coming together ──────────────────────────────────────── */

  /** Out of whatever they were in. */
  private leave(b: AgentSprite): void {
    const previous = this.of.get(b.agentId);
    if (previous) this.end(previous, { farewell: false });
  }

  private join(talk: Live, b: AgentSprite): void {
    this.of.set(b.agentId, talk.id);
    this.host.claim(talk.id, b.agentId, talk.places.get(b.agentId) as Place);
  }

  private walkUp(talk: Live, b: AgentSprite, within?: number): void {
    const place = talk.places.get(b.agentId) as Place;
    b.releaseHold();
    b.moveToPosition(place.x, place.y, () => this.arrive(talk.id, b), { arriveFacing: place.facing, within });
  }

  /** Whoever is free sets off. The first to arrive waits for the other. */
  private send(talk: Live, spec: TalkSpec): void {
    for (const p of talk.people) {
      const b = this.host.body(p);
      if (!b?.active || this.of.get(p) === talk.id || !(spec.free?.includes(p) ?? true)) continue;
      this.leave(b);
      this.join(talk, b);
      this.walkUp(talk, b, spec.within);
    }
  }

  /** Close enough to turn to each other where they stand. */
  private atHand(bodies: AgentSprite[]): boolean {
    return bodies.every((b) => !b.isWalking() && !b.isIndoors() && Math.hypot(b.x - bodies[0].x, b.y - bodies[0].y) <= AT_HAND);
  }

  /** The story has got to people who were waiting for it. */
  private arriveAt(talk: Live, spec: TalkSpec): void {
    this.send(talk, { ...spec, free: undefined });
    talk.coming = false;
    talk.kind = "staged";
    talk.speaker = undefined;
    talk.topic = spec.topic ?? talk.topic;
    this.gatherListeners(talk, spec.listeners ?? []);
    if (talk.settled) {
      for (const p of talk.people) {
        const b = this.host.body(p);
        if (!b || b.isWalking()) continue;
        b.releaseHold();
        b.face((talk.places.get(p) as Place).facing);
      }
      // The place first, then the people in it.
      this.after(talk, 60, () => this.host.onSettled?.(talk));
      return;
    }
    // Whoever is still on the way steps it up.
    for (const p of talk.people) {
      const b = this.host.body(p);
      if (b?.isWalking()) this.walkUp(talk, b, spec.within);
    }
    this.expect(talk);
  }

  /** Not everybody is here yet. */
  private expect(talk: Live): void {
    if (talk.kind === "staged") this.after(talk, LATE_MS, () => { if (!talk.settled) this.host.onGathering?.(talk); });
    this.after(talk, PATIENCE_MS, () => this.waitFor(talk, LAST_CALL_MS - PATIENCE_MS));
  }

  /** Whoever is on the way gets the time it takes to walk up. */
  private waitFor(talk: Live, left: number): void {
    const still = Math.max(0, ...talk.people.map((p) => {
      const b = this.host.body(p);
      if (!b?.active || !b.isWalking() || talk.arrived.has(p)) return 0;
      const pace = b.getPace();
      return pace.wanted > 0 ? (1000 * pace.left) / pace.wanted + SETTLE_MS : 0;
    }));
    if (still === 0 || left <= 0) return this.settle(talk);
    const more = Math.min(left, still);
    this.after(talk, more, () => this.waitFor(talk, left - more));
  }

  /** One or two people already standing around drift within earshot. */
  private gatherListeners(talk: Live, candidates: string[]): void {
    const gap = gapFor(talk.warmth);
    let n = 0;
    for (const id of candidates) {
      if (n >= 2 || this.of.has(id) || talk.people.includes(id)) continue;
      const b = this.host.body(id);
      if (!b?.active || b.isWalking() || b.isIndoors()) continue;
      const side: -1 | 1 = b.x < talk.mid.x ? -1 : 1;
      const place = [earshot(side, gap, 0), earshot(-side as -1 | 1, gap, 0)]
        .map((p) => ({ x: talk.mid.x + p.x, y: talk.mid.y + p.y, facing: p.facing }))
        .find((p) => this.host.standable(p.x, p.y) && !this.host.occupied(p.x, p.y, 22, b)
          && ![...talk.places.values()].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 24));
      if (!place) continue;
      n++;
      talk.listeners.push(id);
      talk.places.set(id, place);
      this.of.set(id, talk.id);
      this.host.claim(talk.id, id, place);
      this.after(talk, 1400 + n * 700, () => {
        if (this.of.get(id) !== talk.id) return;
        b.moveToPosition(place.x, place.y, () => {
          if (this.of.get(id) === talk.id) b.hold(fnv1a(id) % 2 === 0 ? "fold" : "listen");
        }, { arriveFacing: place.facing });
      });
    }
  }

  private arrive(id: string, b: AgentSprite): void {
    const talk = this.talks.get(id);
    if (!talk || this.of.get(b.agentId) !== id || !b.active) return;
    const first = talk.arrived.size === 0;
    talk.arrived.add(b.agentId);
    const place = talk.places.get(b.agentId) as Place;
    b.setActivity("talking");
    b.face(place.facing);
    if (!first) {
      // Eye contact, then the nod back a beat later.
      const other = this.host.body(talk.people.find((p) => p !== b.agentId && talk.arrived.has(p)) ?? "");
      b.playGesture("nod");
      if (other) this.after(talk, 260 + (fnv1a(`${id}|greet`) % 240), () => { if (!other.isWalking()) other.playGesture("nod"); });
    } else {
      b.hold("listen");
      const late = talk.people.map((p) => this.host.body(p)).find((o) => o && o !== b && o.isWalking());
      if (late) {
        b.faceToward(late.x, late.y);
        if (Math.hypot(late.x - b.x, late.y - b.y) > 40) this.after(talk, 240, () => b.playGesture("wave"));
      }
    }
    if (talk.people.every((p) => talk.arrived.has(p) || !this.host.body(p))) this.after(talk, SETTLE_MS, () => this.settle(talk));
  }

  private settle(talk: Live): void {
    if (talk.settled || !this.talks.has(talk.id)) return;
    talk.settled = true;
    talk.readyAt = stageNow(this.host.scene);
    for (const p of talk.people) {
      const b = this.host.body(p);
      if (!b || b.isWalking()) continue;
      b.releaseHold();
      b.face((talk.places.get(p) as Place).facing);
    }
    this.host.onSettled?.(talk);
    if (talk.ending && talk.waiting.length === 0) this.part(talk);
  }

  /* ── Speaking ─────────────────────────────────────────────── */

  /**
   * A line. Held until everyone has arrived and the last voice has finished.
   * Outside any talk it is simply said.
   */
  line(agentId: string, pages: string[], opts: { tone?: BubbleSentiment; holdMs?: number; last?: boolean; gloss?: string[] } = {}): void {
    const talk = this.talks.get(this.of.get(agentId) ?? "");
    const voice: Voice = { agentId, pages, gloss: opts.gloss, tone: opts.tone ?? "neutral", holdMs: opts.holdMs, last: Boolean(opts.last) };
    if (!talk) {
      this.host.body(agentId)?.say(pages, { tone: voice.tone, holdMs: voice.holdMs, gloss: voice.gloss });
      return;
    }
    if (talk.kind === "murmur") {
      talk.speaker = agentId;
      talk.murmurAt = 0;
      return;
    }
    talk.waiting.push(voice);
  }

  private speak(talk: Live, voice: Voice, now: number): void {
    const speaker = this.host.body(voice.agentId);
    if (!speaker?.active) return;
    const previous = talk.speaker;
    if (previous && previous !== voice.agentId) this.board.clear(previous);
    talk.speaker = voice.agentId;
    talk.warmth = afterLine(talk.warmth, voice.tone);
    const others = [...talk.people, ...talk.listeners].filter((p) => p !== voice.agentId);
    const partner = this.host.body(talk.people.find((p) => p !== voice.agentId) ?? "");
    speaker.releaseHold();
    // Speakers gather the thought first and meet the other's eye with it.
    speaker.playGesture("glance");
    this.after(talk, 740, () => { if (partner && talk.speaker === voice.agentId) speaker.faceToward(partner.x, partner.y); });
    const cue = speaker.say(voice.pages, { kind: "line", tone: voice.tone, holdMs: voice.holdMs, gloss: voice.gloss });
    const length = cue ? cue.until - cue.from : voice.pages.reduce((s, p) => s + readingTime(p), 0);
    talk.busyUntil = now + length;
    talk.said++;
    this.host.onVoice?.(talk, voice.agentId, voice.last);

    others.forEach((p, i) => this.listenTo(talk, p, speaker, voice, cue?.holds ?? [length], i));
    if (talk.people.length === 2) this.breathe(talk);
  }

  /** What listening looks like depends on who is speaking and how it lands. */
  private listenTo(talk: Live, id: string, speaker: AgentSprite, voice: Voice, holds: number[], order: number): void {
    const b = this.host.body(id);
    if (!b?.active || b.isWalking()) return;
    const bond = this.host.bond(id, voice.agentId);
    const seed = fnv1a(`${talk.id}|${id}|${voice.pages[0]?.slice(0, 24)}`);
    const chance = (salt: number) => ((seed >>> (salt * 5)) % 100) / 100;
    const place = talk.places.get(id) as Place;
    this.after(talk, 120 + order * 90, () => {
      if (b.isWalking()) return;
      // Whoever is turned to us keeps the open side, and only leans in.
      if (id === talk.turned && place.facing === "down") b.face("down");
      else b.faceToward(speaker.x, speaker.y);
      b.releaseHold();
      if (voice.tone === "negative" && bond.opposed) b.hold("fold");
      else if (chance(1) < 0.55) b.hold("listen");
    });
    // A beat after each thought ends: one quick nod, or a slow doubtful one.
    let at = 0;
    holds.forEach((ms, i) => {
      at += ms;
      if (i === holds.length - 1 && holds.length > 1) return;
      const cue = Math.max(600, at - 380) + order * 170;
      this.after(talk, cue, () => {
        if (b.isWalking() || talk.speaker !== voice.agentId) return;
        if (bond.opposed) {
          if (voice.tone === "negative" && chance(2) < 0.4) b.playGesture("shake");
          else if (chance(3) < 0.5) b.playGesture("doubt");
        } else if (chance(2) < 0.62) b.playGesture("nod");
      });
    });
    // Nobody hears a long thought out without a sign of it: a nod in the
    // middle, or, when it is hard to hear, a hand to the chin.
    let from = 0;
    holds.forEach((ms, i) => {
      const mid = from + ms * (0.42 + 0.2 * chance(i % 5));
      from += ms;
      if (ms < 2900 || chance((i + 3) % 6) < 0.35) return;
      this.after(talk, mid + order * 220, () => {
        if (b.isWalking() || talk.speaker !== voice.agentId) return;
        b.playGesture(voice.tone === "negative" ? (bond.opposed ? "stern" : "worry") : bond.opposed ? "glance" : "nod");
      });
    });
    // Friends fall into the same posture a moment later. Opponents never do.
    if (bond.agree && chance(4) < 0.5) {
      this.after(talk, 1500, () => { if (!b.isWalking() && talk.speaker === voice.agentId) b.playGesture("glad"); });
    }
  }

  /** Step a few pixels in or out as the air between two people changes. */
  private breathe(talk: Live): void {
    if (reducedMotion()) return;
    const [w, e] = talk.people.map((p) => this.host.body(p));
    const [pw, pe] = talk.people.map((p) => talk.places.get(p) as Place);
    if (!w || !e || w.isWalking() || e.isWalking()) return;
    const want = gapFor(talk.warmth);
    const have = pe.x - pw.x;
    const step = Math.max(-4, Math.min(4, want - have)) / 2;
    if (Math.abs(step) < 1) return;
    const nw = Math.round(pw.x - step);
    const ne = Math.round(pe.x + step);
    if (!this.host.standable(nw, pw.y) || !this.host.standable(ne, pe.y)) return;
    pw.x = nw;
    pe.x = ne;
    w.nudgeTo(nw, pw.y);
    e.nudgeTo(ne, pe.y);
  }

  /* ── Ending ───────────────────────────────────────────────── */

  /** This talk (and only this one) is over. Unknown ids are none of ours. */
  end(id: string, opts: { summary?: string; farewell?: boolean } = {}): void {
    const talk = this.talks.get(id);
    if (!talk) return;
    if (opts.farewell === false) return this.disband(talk, false);
    talk.outcome = opts.summary;
    talk.ending = true;
    if (talk.settled && talk.waiting.length === 0 && stageNow(this.host.scene) >= talk.busyUntil) this.part(talk);
  }

  /** Whoever is speaking finishes, and that is that. */
  wrapUp(): void {
    for (const talk of this.talks.values()) if (talk.kind === "staged") {
      talk.waiting.length = 0;
      this.end(talk.id);
    }
  }

  private part(talk: Live): void {
    if (!this.talks.has(talk.id)) return;
    this.host.onParted?.(talk);
    this.disband(talk, true);
  }

  private disband(talk: Live, farewell: boolean): void {
    this.talks.delete(talk.id);
    for (const t of talk.timers) t.remove(false);
    const everyone = [...talk.people, ...talk.listeners].filter((p) => this.of.get(p) === talk.id);
    for (const p of everyone) this.of.delete(p);
    const slow = farewell && !reducedMotion();
    everyone.forEach((p, i) => {
      const b = this.host.body(p);
      this.host.release(p);
      if (!b?.active) return;
      b.releaseHold();
      const go = () => {
        if (!b.active || this.of.has(p)) return;
        b.setActivity("idle");
        this.host.goHome(p);
      };
      if (!slow) return go();
      if (p === talk.turned) {
        // The one it changed stays with it a while.
        b.hold("moved");
        this.later(3600, () => { if (!this.of.has(p) && b.active) b.hold("think"); });
        this.later(6200, go);
        return;
      }
      const place = talk.places.get(p) as Place;
      const away = place.x < talk.mid.x ? -1 : 1;
      b.playGesture("glance");
      this.later(300, () => {
        if (!b.active || this.of.has(p) || b.isWalking()) return;
        if (this.host.standable(b.x + away * 5, b.y)) b.nudgeTo(b.x + away * 5, b.y);
        if (talk.people.includes(p)) b.playGesture(talk.warmth < -0.2 ? "nod" : "wave");
      });
      this.later(1100 + i * 760, go);
    });
  }

  /** Clear the stage at once (a seek, another town, a capture). */
  clear(): void {
    for (const talk of this.talks.values()) {
      for (const t of talk.timers) t.remove(false);
      for (const p of [...talk.people, ...talk.listeners]) {
        this.host.release(p);
        this.host.body(p)?.releaseHold();
      }
    }
    this.talks.clear();
    this.of.clear();
    for (const t of this.loose) t.remove(false);
    this.loose = [];
  }

  /* ── Every frame ──────────────────────────────────────────── */

  update(now: number): void {
    for (const talk of [...this.talks.values()]) {
      if (!talk.settled) continue;
      if (talk.kind === "murmur") {
        this.murmur(talk, now);
        if (talk.ending) this.part(talk);
        continue;
      }
      if (now < talk.busyUntil) continue;
      const next = talk.waiting[0];
      if (next) {
        // Two hundred milliseconds between turns; most of a second before
        // someone answers with something the other will not like.
        const hard = next.tone === "negative" && talk.speaker !== undefined && this.host.bond(next.agentId, talk.speaker).opposed;
        if (now < talk.busyUntil + (talk.speaker ? (hard ? 820 : 210) : 0)) continue;
        talk.waiting.shift();
        this.speak(talk, next, now);
      } else if (talk.ending) this.part(talk);
    }
    if (this.loose.length > 24) this.loose = this.loose.filter((t) => !t.hasDispatched);
  }

  /** The shape of a conversation without its words. */
  private murmur(talk: Live, now: number): void {
    if (now < talk.murmurAt) return;
    const turn = Math.floor(now / 2600);
    const id = talk.speaker && turn % 3 !== 0 ? talk.speaker : talk.people[turn % talk.people.length];
    const b = this.host.body(id);
    const other = this.host.body(talk.people.find((p) => p !== id) ?? "");
    talk.murmurAt = now + 2100 + (fnv1a(`${talk.id}|${turn}`) % 1400);
    if (!b?.active || b.isWalking()) return;
    if (other) b.faceToward(other.x, other.y);
    b.murmur(1500);
    if (other && !other.isWalking() && turn % 2 === 0) {
      this.after(talk, 1500, () => { if (!other.isWalking()) other.playGesture("nod"); });
    }
  }

  private after(talk: Live, ms: number, fn: () => void): void {
    talk.timers.push(this.host.scene.time.delayedCall(ms, () => { if (this.talks.has(talk.id)) fn(); }));
  }

  private later(ms: number, fn: () => void): void {
    this.loose.push(this.host.scene.time.delayedCall(ms, fn));
  }
}
