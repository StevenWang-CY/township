/**
 * Residents — where everybody is, and what they are doing there.
 *
 * The record names a place; this module gives each person a spot in it that
 * is theirs (a step, a bench, a table), a reason to be there from their own
 * routine, and something to do with their hands. Who stands where is a pure
 * function of who, where and when, so a seek always finds the same town.
 */
import Phaser from "phaser";
import type { AgentState, LandmarkData } from "../../types/messages";
import type { StanceState } from "../../lib/stance";
import { fnv1a } from "../../lib/hash";
import { AgentSprite, type AgentActivity, type Direction } from "../AgentSprite";
import { arrivalFacing, deriveActivity, dwellRoles, isEnterable, shouldBeIndoors, weekdayActivity } from "../DayPart";
import type { Pt } from "../NavGrid";
import { Routine, type RoutineEntry } from "../Routine";
import type { Placement, SpotRole } from "../Spots";
import type { WorldClock } from "../WorldClock";
import type { Stance } from "../people/acting";
import type { Cast } from "../people/cast";
import { reducedMotion } from "../../lib/motion";
import { fallbackThought } from "../AmbientLines";
import { stageNow } from "./clock";
import type { TownMap } from "./TownMap";

/** Replay seats stay inside the recorded coordinate's neighbourhood. */
const SEAT_ENVELOPE = { dx: 170, dy: 136 };
const DERIVED: ReadonlySet<AgentActivity> = new Set<AgentActivity>(["home", "sleeping", "eating", "working", "praying"]);
/** At a change of beat people set off over this long, not all at once, and
 *  nobody follows somebody straight out of the same door. */
const STAGGER_MS = 5200;
const ONE_BY_ONE_MS = 1700;
/** Between one errand and the next. */
const BREATHER_MS = 1600;
/** A night: the street empties, and fills again. */
const FADE_MS = 480;

export type Resident = AgentState & { routine?: RoutineEntry[] };

export interface Person {
  body: AgentSprite;
  routine?: Routine;
  topConcerns: string[];
  idleThoughts?: string[];
  relationships?: Record<string, string>;
  /** Landmark they are at, or on their way to. */
  location?: string;
  lastRoutineTime?: string;
  arrivedAtMin?: number;
  /** Bumped by every new errand, so an older one never lands. */
  errand: number;
  /** Where they are wanted next, once they have got to where they are going. */
  next?: { to: string; x?: number; y?: number };
  idle?: Phaser.Time.TimerEvent;
  /** Next idle action in scene time. */
  metAt?: number;
  /** Gone in because there was no room left outside. */
  tucked?: boolean;
  /** Off to another town: on their way out, or as soon as their talk is over. */
  leaving?: boolean;
}

export interface Seat extends Pt {
  facing?: Direction;
  activity: AgentActivity;
  indoors: boolean;
  landmark: string;
  role?: SpotRole;
}

export interface ResidentsHost {
  scene: Phaser.Scene;
  map: TownMap;
  clock: WorldClock;
  cast(): Cast;
  scenarioTown: string;
  /** Recorded playback: nothing may happen that the record does not say. */
  replay: boolean;
  bodies: Map<string, AgentSprite>;
  player(): AgentSprite | null;
  stance(agent: AgentState): StanceState;
  busy(agentId: string): boolean;
  townColor(townId: string): string;
  /** The warm blink of a door as someone goes through it. */
  onDoor(at: Pt): void;
  /** A chair drawn up, a bench taken. */
  onSeat?(at: Pt): void;
  /** Is this spot on screen right now? */
  inView(x: number, y: number): boolean;
  /** Is someone standing here, or on their way here? */
  occupied(x: number, y: number, clearance: number, except: AgentSprite): boolean;
}

export class Residents {
  readonly people = new Map<string, Person>();
  private spawnCursor = 0;
  /** By place: when the last of them set off, in scene time. */
  private readonly left = new Map<string, number>();
  private thoughtUntil = 0;

  constructor(private readonly host: ResidentsHost) {}

  private get map(): TownMap { return this.host.map; }

  /* ── Coming and going ─────────────────────────────────────── */

  add(agent: Resident, spawnAt?: Pt): Person {
    const known = this.people.get(agent.id);
    if (known) return known;
    const { scene, cast } = this.host;
    const routine = agent.routine ? new Routine(agent.routine) : undefined;
    const location = this.firstLocation(agent.location, routine);
    const doors = [...this.map.doors.values()];
    const at = spawnAt ?? (location ? this.map.door(location) : undefined)
      ?? doors[this.spawnCursor++ % Math.max(1, doors.length)] ?? { x: 600, y: 400 };
    const home = agent.home_town ?? agent.town;
    const looks = cast();
    looks.brief([agent]);
    const body = new AgentSprite(scene, at.x, at.y, {
      id: agent.id,
      name: agent.name,
      look: looks.lookOf(agent.id),
      partner: looks.partnerOf(agent.id),
      stance: this.host.stance(agent),
      tier: agent.tier === "neighbor" ? "neighbor" : "voice",
      visitorOf: home !== this.host.scenarioTown ? { town: home, color: this.host.townColor(home) } : undefined,
    });
    body.setPathResolver((from, to, opts) => this.map.route(from, to, opts));
    this.host.bodies.set(agent.id, body);
    const person: Person = {
      body, routine, location,
      topConcerns: agent.top_concerns ?? [],
      idleThoughts: agent.idle_thoughts,
      relationships: agent.relationships,
      errand: 0,
    };
    this.people.set(agent.id, person);
    this.scheduleIdle(agent.id);
    return person;
  }

  remove(agentId: string): void {
    const p = this.people.get(agentId);
    p?.idle?.remove(false);
    p?.body.destroy();
    this.people.delete(agentId);
    this.host.bodies.delete(agentId);
    this.map.spots.release(agentId);
  }

  clear(): void { for (const id of [...this.people.keys()]) this.remove(id); }

  /** Off to another town for the day: out by the nearest way, and gone. A
   *  talk we are listening to is finished first, and `goHome` sees them off. */
  depart(agentId: string): void {
    const p = this.people.get(agentId);
    if (!p) return;
    if (reducedMotion()) return this.remove(agentId);
    p.leaving = true;
    p.next = undefined;
    if (!this.host.busy(agentId)) this.seeOff(p);
  }

  private seeOff(p: Person): void {
    const { body } = p;
    const errand = ++p.errand;
    const going = () => body.active && p.leaving === true && p.errand === errand;
    this.map.spots.release(body.agentId, "dwell");
    const way = this.map.waysFrom(body.x, body.y)[0] ?? { x: body.x, y: body.y };
    const leave = () => {
      if (going()) body.moveToPosition(way.x, way.y, () => {
        if (going()) this.host.scene.tweens.add({ targets: body, alpha: 0, duration: 420, ease: "Sine.easeIn", onComplete: () => { if (going()) this.remove(body.agentId); } });
      });
    };
    if (body.isIndoors()) body.stepOut(leave);
    else leave();
  }

  /** On the way out, and wanted here after all. */
  private turnBack(p: Person): boolean {
    if (!p.leaving) return false;
    p.leaving = false;
    this.host.scene.tweens.killTweensOf(p.body);
    p.body.setAlpha(1);
    return true;
  }

  /** Someone from another town walks in along the nearest road. */
  arrive(agent: Resident, to: string, x?: number, y?: number): void {
    if (this.people.has(agent.id)) return this.move(agent.id, to, x, y);
    const goal = this.map.door(to) ?? (Number.isFinite(x) && Number.isFinite(y) ? { x: x as number, y: y as number } : { x: 600, y: 400 });
    const { body } = this.add(agent, this.map.waysFrom(goal.x, goal.y)[0]);
    // Set off in the same turn: two arrivals must not stand stacked at the
    // town line while they fade in.
    this.move(agent.id, to, x, y);
    if (reducedMotion()) return;
    body.setAlpha(0);
    this.host.scene.tweens.add({ targets: body, alpha: 1, duration: 420, ease: "Sine.easeOut" });
  }

  /** A live town before its first event: everyone where their day has them. */
  bootstrap(agents: Resident[]): boolean {
    let added = false;
    for (const agent of agents) {
      if (this.people.has(agent.id)) continue;
      const p = this.add(agent);
      this.snap(agent.id, this.seat(agent.id, p.location), p.body.getStance(), Boolean(agent.decided));
      added = true;
    }
    return added;
  }

  /** Match a recorded moment exactly: no walks, no words, no flourish. */
  sync(agents: Resident[], positions: Record<string, { location: string; x?: number; y?: number }>): void {
    const wanted = new Set(agents.map((a) => a.id));
    for (const id of [...this.people.keys()]) if (!wanted.has(id)) this.remove(id);
    // Reducer order, from scratch: the same record always seats the same way.
    this.map.spots.clear();
    this.left.clear();
    for (const agent of agents) {
      const { routine } = this.add(agent);
      const at = positions[agent.id];
      const recorded = Number.isFinite(at?.x) && Number.isFinite(at?.y) ? { x: at.x as number, y: at.y as number } : undefined;
      const asked = agent.activity && agent.activity !== "walking" ? agent.activity : "idle";
      // Before the record first says where someone went, their own day does.
      const place = at?.location ?? this.firstLocation(agent.location, routine);
      this.snap(agent.id, this.seat(agent.id, place, recorded, asked), this.host.stance(agent), Boolean(agent.decided));
    }
  }

  private snap(agentId: string, seat: Seat, stance: StanceState, decided: boolean): void {
    const p = this.people.get(agentId);
    if (!p) return;
    p.errand++;
    p.next = undefined;
    p.leaving = false;
    p.body.syncReplayState(seat.x, seat.y, stance, seat.activity, { decided, indoors: seat.indoors });
    if (seat.facing) p.body.face(seat.facing);
    this.dress(agentId, seat);
  }

  /* ── A night ──────────────────────────────────────────────── */

  /** People go in as the light does. */
  nightfall(): void {
    for (const [id, p] of this.people) {
      if (!p.body.active || p.body.isIndoors() || this.host.busy(id)) continue;
      p.errand++;
      p.next = undefined;
      this.host.scene.tweens.add({ targets: p.body, alpha: 0, duration: FADE_MS, delay: fnv1a(`dusk|${id}`) % 260 });
    }
  }

  /** Morning: everybody is out again, where the new day has them. */
  wake(agents: Resident[], positions: Record<string, { location: string; x?: number; y?: number }>): void {
    this.sync(agents, positions);
    for (const [id, { body }] of this.people) {
      if (body.isIndoors()) continue;
      body.setAlpha(0);
      this.host.scene.tweens.add({ targets: body, alpha: 1, duration: FADE_MS, delay: fnv1a(`dawn|${id}`) % 640 });
    }
  }

  /** Landmark data arrived late: everyone finds their place again. */
  reseat(): void {
    this.map.spots.clear();
    for (const [id, p] of this.people) {
      if (p.body.active) this.snap(id, this.seat(id, p.location ?? this.firstLocation("", p.routine)), p.body.getStance(), p.body.isDecided());
    }
  }

  /* ── Moving ───────────────────────────────────────────────── */

  move(agentId: string, to: string, x?: number, y?: number, opts: { soon?: boolean } = {}): void {
    const p = this.people.get(agentId);
    if (!p) return;
    const back = this.turnBack(p);
    // One errand at a time: they get to where they are going, and then only
    // the last thing that came up meanwhile is still worth doing.
    if (!opts.soon && !back && p.body.isWalking() && !this.host.busy(agentId) && !reducedMotion()) {
      p.next = { to, x, y };
      return;
    }
    p.next = undefined;
    const from = p.location ?? "";
    const recorded = Number.isFinite(x) && Number.isFinite(y) ? { x: x as number, y: y as number } : undefined;
    // Leaving frees the old spot before the new one is chosen.
    this.map.spots.release(agentId, "dwell");
    const seat = this.seat(agentId, to, recorded);
    const errand = ++p.errand;
    const go = () => {
      if (p.errand !== errand || !p.body.active || this.host.busy(agentId)) return;
      p.body.moveToPosition(seat.x, seat.y, () => {
        if (!p.body.active || p.errand !== errand || this.host.busy(agentId)) return;
        this.settle(agentId, seat);
        const { next } = p;
        p.next = undefined;
        if (!next || this.isAt(agentId, next.to)) return;
        this.host.scene.time.delayedCall(BREATHER_MS, () => { if (p.errand === errand && p.body.active) this.move(agentId, next.to, next.x, next.y); });
      }, { arriveFacing: seat.facing });
    };
    const wait = opts.soon || p.body.isWalking() || !this.host.inView(p.body.x, p.body.y) ? 0 : this.turnToLeave(agentId, from, to);
    if (wait === 0 || reducedMotion()) go();
    else this.host.scene.time.delayedCall(wait, go);
  }

  /** How long they hang on before they go. */
  private turnToLeave(agentId: string, from: string, to: string): number {
    const now = stageNow(this.host.scene);
    const when = now + (fnv1a(`${agentId}|${to}|${this.host.clock.day ?? 0}`) % STAGGER_MS);
    const at = Math.max(when, (this.left.get(from) ?? 0) + ONE_BY_ONE_MS);
    this.left.set(from, at);
    return at - now;
  }

  /** Are they at this place, or on their way there? */
  isAt(agentId: string, place: string): boolean {
    const p = this.people.get(agentId);
    return p?.location !== undefined && !p.leaving && p.location === (this.map.resolve(place) ?? place);
  }

  private settle(agentId: string, seat: Seat): void {
    const { body } = this.people.get(agentId) as Person;
    if (seat.activity !== "idle") body.setActivity(seat.activity);
    if (seat.indoors) {
      this.host.onDoor(seat);
      body.setIndoors(true);
      return;
    }
    if (seat.role === "table" || seat.role === "bench") this.host.onSeat?.(seat);
    this.dress(agentId, seat);
  }

  /** Something to do with your hands: a paper on the step, a seat taken. */
  private dress(agentId: string, seat: Seat): void {
    const body = this.people.get(agentId)?.body;
    if (!body) return;
    const taste = fnv1a(`manner|${agentId}|${seat.landmark}`) % 10;
    let manner: Stance = "idle";
    let lift = 0;
    if (!seat.indoors) {
      if (seat.role === "bench") { manner = "sit"; lift = 5; }
      else if (seat.role === "table") { manner = "sit"; lift = 3; }
      else if (seat.role === "porch") manner = taste < 4 ? "read" : taste < 6 ? "phone" : taste < 7 ? "fold" : "idle";
      else if (seat.role === "platform") manner = taste < 4 ? "phone" : taste < 6 ? "read" : "idle";
      else if (seat.role === "window") manner = taste < 3 ? "phone" : "idle";
      else if (seat.role === "lawn") manner = taste < 2 ? "read" : taste < 4 ? "phone" : "idle";
    }
    body.setManner(manner, lift);
  }

  /** Out of a conversation, a queue or a crowd, and back to their own day. */
  goHome(agentId: string): void {
    const p = this.people.get(agentId);
    if (!p?.body.active) return;
    if (p.leaving) return this.seeOff(p);
    const to = p.location ?? this.firstLocation("", p.routine);
    if (to) this.move(agentId, to, undefined, undefined, { soon: true });
  }

  /** Nobody stands in front of two people talking, or close enough behind to
   *  be hidden by them: whoever happened to be there finds another place. */
  makeRoom(at: Pt, now = false, except?: string): void {
    const theirs = (p: Pt): boolean => {
      const dx = Math.abs(p.x - at.x);
      const dy = p.y - at.y;
      return dx <= 54 && dy >= (dx < 34 ? -28 : -14) && dy <= 50;
    };
    for (const [id, { body, location }] of this.people) {
      if (id === except || !body.active || body.isIndoors() || this.host.busy(id)) continue;
      if (body.isWalking()) {
        // On the way to a seat that is taken up now: another one will do.
        const seat = this.map.spots.placementOf(id);
        if (seat && location && theirs(seat)) this.move(id, location, undefined, undefined, { soon: true });
      } else if (theirs(body) && !this.shift(id, at.x + (body.x < at.x ? -80 : 80), body.y, body.x < at.x ? "right" : "left", now) && location) {
        // Nothing free beside them: somewhere else in the same place.
        this.move(id, location, undefined, undefined, { soon: true });
      }
    }
  }

  /** Out from behind whatever stands in front of them, so we see who it is. */
  intoView(agentId: string, seen: (at: Pt) => boolean): void {
    const p = this.people.get(agentId);
    if (!p || p.body.isWalking() || this.host.busy(agentId) || seen(p.body)) return;
    this.shift(agentId, p.body.x, p.body.y, "down", false, seen);
  }

  /** Too close to someone they are not with: a few steps, the other way. */
  stepAside(who: AgentSprite, from: Pt): void {
    const away = who.x < from.x ? -1 : 1;
    this.shift(who.agentId, who.x + away * 26, who.y, who.currentDirection);
  }

  /** Over to the nearest free ground there, which is where they stand now.
   *  Nobody crosses a road to be out of the way. False when there is none. */
  private shift(agentId: string, x: number, y: number, facing: Direction, now = false, seen?: (at: Pt) => boolean): boolean {
    const p = this.people.get(agentId);
    if (!p || this.host.busy(agentId)) return true;
    const { body } = p;
    const taken = (fx: number, fy: number) => this.host.occupied(fx, fy, 34, body) || (seen !== undefined && !seen({ x: fx, y: fy }));
    // A step to one side will do on the other.
    const to = this.map.stepTo(body, { x, y }, taken)
      ?? (Math.abs(x - body.x) < 40 ? this.map.stepTo(body, { x: 2 * body.x - x, y }, taken) : null);
    if (!to) return false;
    this.map.spots.reserveAt(p.location ?? "", agentId, to, "dwell", facing);
    if (now || reducedMotion()) body.stopAt(to.x, to.y);
    else body.moveToPosition(to.x, to.y, undefined, { arriveFacing: facing });
    return true;
  }

  /** Someone else has them now (a talk, the queue): drop pending errands. */
  borrow(agentId: string): void {
    const p = this.people.get(agentId);
    if (!p) return;
    p.errand++;
    // Afterwards they go where they were wanted, not where they were going.
    if (p.next) p.location = this.map.resolve(p.next.to) ?? p.next.to;
    p.next = undefined;
  }

  /* ── Where and why ────────────────────────────────────────── */

  /** The routine stop for the scene clock, with the weekday's say. */
  entry(routine: Routine | undefined): RoutineEntry | undefined {
    const { clock } = this.host;
    const base = routine?.currentEntryAt(clock.hour, clock.minute);
    if (!routine || !clock.weekday) return base;
    return weekdayActivity(base, clock.weekday, { hour: clock.fractionalHour(), routine: routine.entries, landmarks: this.map.landmarks });
  }

  private firstLocation(stated: string, routine?: Routine): string | undefined {
    const resolve = (name?: string) => (name ? this.map.resolve(name) : undefined);
    const stop = resolve(this.entry(routine)?.location);
    const said = resolve(stated);
    // A street is not somewhere to stand; the routine knows better.
    if (said && this.map.landmark(said)?.type !== "road" && !stop) return said;
    return stop ?? said ?? resolve(routine?.entries[0]?.location);
  }

  private doing(p: Person, landmark: LandmarkData | undefined, name: string): { activity: AgentActivity; indoors: boolean } {
    const { clock } = this.host;
    const now = this.entry(p.routine);
    const here = now && now.location === name ? now : undefined;
    const activity = deriveActivity(here, landmark, clock.partOfDay(), clock.fractionalHour());
    return { activity, indoors: shouldBeIndoors(landmark, activity, clock.fractionalHour(), here?.activity) };
  }

  private seat(agentId: string, location: string | undefined, recorded?: Pt, asked?: AgentActivity): Seat {
    const p = this.people.get(agentId) as Person;
    const name = location ? (this.map.resolve(location) ?? location) : "";
    const landmark = this.map.landmark(name);
    const derived = this.doing(p, landmark, name);
    const activity = asked && !["idle", "walking", "talking"].includes(asked) ? asked : derived.activity;
    const indoors = activity === derived.activity
      ? derived.indoors
      : shouldBeIndoors(landmark, activity, this.host.clock.fractionalHour());
    p.location = name || undefined;
    let place = this.reserve(agentId, name, landmark, activity, indoors, recorded);
    // The steps, the bench and the window are taken: whoever comes next goes
    // in, as people do, and the pavement stays a pavement.
    p.tucked = place.overflow && !indoors && isEnterable(landmark) && this.map.spots.doorOf(name) !== undefined;
    if (p.tucked) place = this.reserve(agentId, name, landmark, activity, true, recorded);
    return {
      x: place.x, y: place.y, facing: place.facing ?? arrivalFacing(landmark), activity,
      indoors: (indoors || p.tucked) && place.spot?.role === "door", landmark: name, role: place.spot?.role,
    };
  }

  private reserve(
    agentId: string, name: string, landmark: LandmarkData | undefined, activity: AgentActivity, indoors: boolean, recorded?: Pt,
  ): Placement {
    const { grid, spots } = this.map;
    const door = this.map.door(name);
    // Overflow seats spread from the door; when the recorded coordinate lies
    // too far from it, from the standable ground nearest that coordinate.
    const near = recorded ? grid.nearestWalkable(recorded.x, recorded.y, 100, { avoidRoad: true }) ?? recorded : undefined;
    const close = !door || !recorded || (Math.abs(door.x - recorded.x) <= SEAT_ENVELOPE.dx && Math.abs(door.y - recorded.y) <= SEAT_ENVELOPE.dy);
    const apron = (close ? door : undefined) ?? near ?? door ?? { x: 600, y: 400 };
    const envelope = recorded ? { near: recorded, envelope: SEAT_ENVELOPE } : {};
    if (indoors && spots.doorOf(name)) {
      const inside = spots.reserve(name, agentId, ["door"], { shared: true, apron, ...envelope });
      if (inside.spot) return inside;
      spots.release(agentId, "dwell");
    }
    return spots.reserve(name, agentId, dwellRoles(landmark, activity), { apron, ...envelope });
  }

  /* ── The hour changes ─────────────────────────────────────── */

  /** Nobody keeps sleeping at half past twelve, and the diner fills at noon. */
  onHour(): void {
    for (const [id, p] of this.people) {
      const { body } = p;
      if (!body.active || body.isWalking() || p.leaving || !p.location || this.host.busy(id)) continue;
      const current = body.getActivity();
      if (current !== "idle" && !DERIVED.has(current)) continue;
      const { activity, indoors } = this.doing(p, this.map.landmark(p.location), p.location);
      if (p.tucked && body.isIndoors()) continue;
      if ((indoors && Boolean(this.map.spots.doorOf(p.location))) !== body.isIndoors()) {
        this.move(id, p.location);
        continue;
      }
      if (activity !== current) body.setActivity(activity);
    }
  }

  /** Live towns: everyone sets off for the next stop of their own day. */
  onMinute(): void {
    const { clock } = this.host;
    const now = clock.hour * 60 + clock.minute;
    for (const [id, p] of this.people) {
      const entry = this.entry(p.routine);
      if (!entry || p.leaving || p.lastRoutineTime === entry.time || this.host.busy(id)) continue;
      const due = Routine.timeToMinutes(entry.time);
      if (due <= now && now < due + (fnv1a(`${id}|${entry.time}`) % 9)) continue;
      const location = this.map.resolve(entry.location);
      if (!location) continue;
      p.lastRoutineTime = entry.time;
      p.arrivedAtMin = now;
      this.move(id, location);
    }
  }

  /* ── Between things ───────────────────────────────────────── */

  private scheduleIdle(agentId: string): void {
    const p = this.people.get(agentId);
    if (!p) return;
    p.idle?.remove(false);
    p.idle = this.host.scene.time.delayedCall(4200 + Math.random() * 6500, () => this.idleBeat(agentId));
  }

  private idleBeat(agentId: string): void {
    const p = this.people.get(agentId);
    if (!p?.body.active) return;
    this.scheduleIdle(agentId);
    const { body } = p;
    if (body.isWalking() || body.isIndoors() || this.host.busy(agentId) || reducedMotion()) return;
    const manner = body.getManner();
    const roll = Math.random();
    // Someone reading only looks up when a neighbour comes near.
    if (manner === "read" || manner === "phone" || manner === "sit") {
      if (roll < 0.35) this.glanceAround(p);
      return;
    }
    if (roll < 0.5) return this.glanceAround(p);
    if (roll < 0.62) return body.playGesture("think");
    if (roll < 0.74 && !this.host.replay) return this.think(agentId, p);
  }

  /** Look up and down the street, then settle back. */
  private glanceAround(p: Person): void {
    const { body } = p;
    const dirs: Direction[] = ["up", "right", "down", "left"];
    const home = this.map.spots.placementOf(body.agentId)?.facing ?? body.currentDirection;
    // Turning to a neighbour who is near reads better than turning to a wall.
    const near = [...this.host.bodies.values()].find((o) => o !== body && o.active && !o.isIndoors() && Math.hypot(o.x - body.x, o.y - body.y) < 64);
    if (near) body.faceToward(near.x, near.y);
    else body.face(dirs[(dirs.indexOf(body.currentDirection) + (Math.random() < 0.5 ? 1 : 3)) % 4]);
    this.host.scene.time.delayedCall(1300 + Math.random() * 900, () => {
      if (body.active && !body.isWalking() && !this.host.busy(body.agentId)) body.face(home);
    });
  }

  /** One unspoken thought at a time in the whole town, and only on screen. */
  private think(agentId: string, p: Person): void {
    const now = stageNow(this.host.scene);
    const hour = this.host.clock.fractionalHour();
    if (now < this.thoughtUntil || hour >= 22 || hour < 6.5 || !this.host.inView(p.body.x, p.body.y)) return;
    const bank = p.idleThoughts?.length ? p.idleThoughts : undefined;
    const thought = bank ? bank[Math.floor(Math.random() * bank.length)] : fallbackThought(agentId, Math.floor(now / 1000));
    this.thoughtUntil = now + 9000;
    p.body.say([thought], { kind: "thought" });
  }

  /** Buildings with someone inside, and how the people there lean. */
  homes(): { occupied: Map<string, number>; leanings: Map<string, string> } {
    const occupied = new Map<string, number>();
    const votes = new Map<string, Map<string, number>>();
    for (const p of this.people.values()) {
      if (!p.body.active || !p.body.isIndoors() || !p.location) continue;
      occupied.set(p.location, (occupied.get(p.location) ?? 0) + 1);
      const s = p.body.getStance();
      if (s.undecided) continue;
      const at = votes.get(p.location) ?? new Map<string, number>();
      at.set(s.color, (at.get(s.color) ?? 0) + 1);
      votes.set(p.location, at);
    }
    const leanings = new Map<string, string>();
    for (const [name, at] of votes) {
      const best = [...at.entries()].sort((a, b) => b[1] - a[1])[0];
      if (best) leanings.set(name, best[0]);
    }
    return { occupied, leanings };
  }

  /** Everyone at a place: inside it, on its steps, or seated there. */
  at(name: string): string[] {
    const lm = this.map.landmark(name);
    const door = this.map.doors.get(name);
    const seated = new Set(this.map.spots.agentsAt(name));
    const out: string[] = [];
    for (const [id, { body, leaving }] of this.people) {
      if (!body.active || leaving) continue;
      const inside = lm && body.x >= lm.x && body.x <= lm.x + lm.width && body.y >= lm.y && body.y <= lm.y + lm.height;
      if (inside || seated.has(id) || (door && Math.hypot(body.x - door.x, body.y - door.y) <= 72)) out.push(id);
    }
    return out;
  }
}
