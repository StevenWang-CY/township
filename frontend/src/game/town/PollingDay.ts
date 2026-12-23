/**
 * PollingDay — the day the talking stops.
 *
 * People come when they come, take the end of the line, and move up as it
 * moves. One at a time they step up beside the box, take a breath, drop the
 * ballot, get their sticker and go on with the day. The voters the story will come to
 * set off ahead of it and wait near the front for their moment. When the
 * count is in, whoever wants to gathers on the green. Only residents whose
 * story lets them vote are ever at the box.
 */
import type { AgentSprite, Direction } from "../AgentSprite";
import type { CivicLayer } from "../CivicLayer";
import type { Pt } from "../NavGrid";
import { facingOf } from "../people/gait";
import { fnv1a } from "../../lib/hash";
import { reducedMotion } from "../../lib/motion";
import type { TownMap } from "./TownMap";

export interface PollingHost {
  scene: Phaser.Scene;
  map: TownMap;
  civic(): CivicLayer | undefined;
  residents(): AgentSprite[];
  /** In a conversation the story is telling. */
  busy(agentId: string): boolean;
  /** Excuse them from any other. */
  excuse(agentId: string): void;
  borrow(agentId: string): void;
  goHome(agentId: string): void;
  /** The voter the story is with has stepped up to the box. */
  onBallot?(who: AgentSprite): void;
  /** A ballot drops into the box. */
  onDrop?(at: Pt): void;
}

/** Time between one person setting off for the polls and the next. */
const ARRIVALS_MS = 700;
/** Room between two people in line, and before the box. */
const APART = 30;
const FROM_BOX = 22;
/** From a hand going out with the paper to the paper going in: the gesture
 *  gets there this long after it begins (acting.ts). */
const REACH_MS = 580;
/** And this long after that it is in, and there is a sticker. */
const DROP_MS = 320;
/** The one the story is with looks at it once more. */
const BREATH_MS = 640;
/** Places worked out ahead. A longer line goes on the same way. */
const LINE = 14;

interface Place extends Pt { facing: Direction }

export class PollingDay {
  /** Front first: standing in their place, or on the way to it. */
  private line: AgentSprite[] = [];
  /** Whoever is at the box, or on the last steps to it. */
  private atBox: AgentSprite | null = null;
  /** Everyone between setting off and going home again. */
  private readonly voting = new Set<string>();
  /** In line until the story comes to them. */
  private readonly called = new Set<string>();
  /** The voter the story is with. */
  private lead: string | null = null;
  private winner: string | null = null;
  private places: { box: Place; at: Place[] } | null = null;
  /** What is still to come of today. None of it happens after a jump. */
  private readonly timers = new Set<Phaser.Time.TimerEvent>();

  constructor(private readonly host: PollingHost) {}

  private after(ms: number, then: () => void): void {
    const timer = this.host.scene.time.delayedCall(ms, () => { this.timers.delete(timer); then(); });
    this.timers.add(timer);
  }

  /** On their way to vote, or in line: leave them be. */
  has(agentId: string): boolean { return this.voting.has(agentId); }
  /** The story is with them, or soon will be. */
  awaited(agentId: string): boolean { return this.lead === agentId || this.called.has(agentId); }
  get active(): boolean { return this.voting.size > 0 || this.atBox !== null; }
  /** At the box with nothing left to walk, or not on their way to it at all. */
  hasArrived(agentId: string): boolean {
    return !this.voting.has(agentId) || (this.atBox?.agentId === agentId && !this.atBox.isWalking());
  }

  /* ── The line ─────────────────────────────────────────────── */

  /** Where somebody stands to vote. */
  private box(): Place | null {
    const civic = this.host.civic();
    return civic?.isPollingOpen() ? civic.getVotingPlace() : null;
  }

  /** Somebody who is free to go and vote now. */
  private voter(agentId: string): AgentSprite | null {
    const v = this.host.residents().find((b) => b.agentId === agentId);
    return !v?.active || v.isDecided() || this.voting.has(agentId) || this.host.busy(agentId) ? null : v;
  }

  /** Down the walk the way the rope runs, and on past the end of it. */
  private placesFrom(box: Place): Place[] {
    const known = this.places?.box.x === box.x && this.places.box.y === box.y ? this.places.at : null;
    const needed = Math.max(LINE, this.line.length);
    if (known && known.length >= needed) return known;
    const { civic, map } = this.host;
    const at = known ?? [];
    const add = (p: Pt) => {
      const ahead = at[at.length - 1] ?? box;
      at.push({ x: p.x, y: p.y, facing: facingOf(ahead.x - p.x, ahead.y - p.y, "up") });
    };
    if (!known) {
      const poll = civic()?.getPollingPlace();
      const rope = [...map.spots.spotsOf(poll?.name ? map.resolve(poll.name) ?? poll.name : "", "queue")].sort((a, b) => a.order - b.order);
      for (const p of rope.length > 0 ? rope : civic()?.getBallotQueueSlots(4) ?? []) if (Math.hypot(p.x - box.x, p.y - box.y) >= FROM_BOX) add(p);
    }
    while (at.length < needed) {
      const last = at[at.length - 1] ?? box;
      const before = at[at.length - 2] ?? { x: last.x, y: last.y - 1 };
      const d = Math.hypot(last.x - before.x, last.y - before.y) || 1;
      const on = { x: last.x + ((last.x - before.x) / d) * APART, y: last.y + ((last.y - before.y) / d) * APART };
      add(map.freeNear(on.x, on.y, (x, y) => at.some((q) => Math.hypot(q.x - x, q.y - y) < APART * 0.8) || Math.hypot(box.x - x, box.y - y) < FROM_BOX));
    }
    this.places = { box, at };
    return at;
  }

  /** Everyone goes to where their place in line is now, front first. */
  private moveUp(within?: number): void {
    const box = this.box();
    if (!box) return;
    const places = this.placesFrom(box);
    // Called away to a conversation: they have voted all the same.
    for (const v of this.line.filter((b) => !b.active || this.host.busy(b.agentId))) {
      if (v.active) v.setDecided(v.getStance().optionId, "silent");
      this.leave(v.agentId, false);
    }
    this.line.forEach((v, i) => {
      const at = places[i];
      const bound = v.getReservedTarget() ?? v;
      if (Math.hypot(bound.x - at.x, bound.y - at.y) < 5) return;
      this.host.map.spots.reserveAt("", v.agentId, at, "queue", at.facing);
      const go = () => {
        if (!v.active || this.line[i] !== v) return;
        v.releaseHold();
        v.moveToPosition(at.x, at.y, () => this.inPlace(v), { arriveFacing: at.facing, within: this.called.has(v.agentId) ? within : undefined });
      };
      if (v.isWalking() || i === 0) go();
      else this.after(170 * i, go);
    });
    this.serve();
  }

  private inPlace(v: AgentSprite): void {
    if (!v.active || !this.line.includes(v)) return;
    // Next up has the paper out already.
    v.hold(this.line[0] === v ? "ballot" : fnv1a(v.agentId) % 2 === 0 ? "phone" : "fold");
    this.serve();
  }

  /** Whoever is first steps up, once the box is free. */
  private serve(): void {
    const box = this.box();
    const v = this.line[0];
    if (!box || !v || this.atBox || this.called.has(v.agentId)) return;
    if (this.lead !== v.agentId && v.isWalking()) return;
    this.stepUp(v, box);
  }

  /* ── Coming to vote ───────────────────────────────────────── */

  /** The polls open and people come when they come. */
  open(order: string[]): void {
    order.forEach((id, i) => {
      if (reducedMotion()) return;
      this.after(ARRIVALS_MS * i, () => this.cast(id));
    });
  }

  private join(v: AgentSprite, at: number): void {
    this.host.excuse(v.agentId);
    this.host.borrow(v.agentId);
    this.voting.add(v.agentId);
    // The newspaper stays on the step.
    v.setManner("idle");
    this.line.splice(at, 0, v);
  }

  /**
   * The story comes to this voter before long: they set off now and wait
   * near the front, a few steps from the box. `there` when the page has just
   * turned, or a visitor jumped straight to it: they are in line already.
   */
  call(agentId: string, { there = false, within }: { there?: boolean; within?: number } = {}): boolean {
    const box = this.box();
    const v = box && !reducedMotion() ? this.voter(agentId) : null;
    if (!v || !box) return false;
    const at = this.line.filter((b) => this.called.has(b.agentId)).length;
    this.called.add(agentId);
    this.join(v, at);
    if (there) {
      const place = this.placesFrom(box)[at];
      v.stopAt(place.x, place.y);
      v.face(place.facing);
      this.inPlace(v);
    }
    this.moveUp(within);
    return true;
  }

  /**
   * One ballot on the record: this person comes to vote now. The story's own
   * voters go straight up, and are at the box within the time given.
   */
  cast(agentId: string, opts: { lead?: boolean; within?: number } = {}): boolean {
    if (this.called.has(agentId)) {
      if (!opts.lead) return false;
      this.leave(agentId, false);
    }
    const box = this.box();
    const v = this.voter(agentId);
    if (!v) return false;
    if (!box || reducedMotion()) {
      v.setDecided(v.getStance().optionId, reducedMotion() ? "silent" : "stamp");
      return false;
    }
    if (opts.lead) this.lead = agentId;
    this.join(v, opts.lead ? 0 : this.line.length);
    if (opts.lead && !this.atBox) this.stepUp(v, box, opts.within);
    else this.moveUp();
    return true;
  }

  /** A talk has called them away, out of the line or from the box itself.
   *  Their ballot is on the record all the same. */
  calledAway(agentId: string): void {
    if (!this.voting.has(agentId)) return;
    const v = this.atBox?.agentId === agentId ? this.atBox : this.line.find((b) => b.agentId === agentId);
    if (v?.active && !this.called.has(agentId)) v.setDecided(v.getStance().optionId, "silent");
    if (this.atBox?.agentId === agentId) this.atBox = null;
    this.leave(agentId);
  }

  private stepUp(v: AgentSprite, box: Place, within?: number): void {
    const { map } = this.host;
    this.atBox = v;
    this.line = this.line.filter((b) => b !== v);
    map.spots.release(v.agentId, "queue");
    v.releaseHold();
    const lead = this.lead === v.agentId;
    const here = () => this.atBox === v;
    const done = () => {
      if (!here()) return;
      this.atBox = null;
      this.leave(v.agentId);
    };
    v.moveToPosition(box.x, box.y, () => {
      if (!v.active || !here()) return done();
      if (lead) this.host.onBallot?.(v);
      // A breath before letting go of it.
      const breath = lead ? BREATH_MS : 0;
      if (lead) v.hold("ballot");
      const vote = () => { if (v.active && here()) v.setActivity("voting", true); };
      if (lead) this.after(breath, vote);
      else vote();
      this.after(breath + REACH_MS, () => { if (v.active && here()) this.host.onDrop?.(box); });
      this.after(breath + REACH_MS + DROP_MS, () => {
        if (!v.active || !here()) return done();
        v.setDecided(v.getStance().optionId, "stamp");
        this.after(620, () => {
          if (v.active && here()) {
            v.setActivity("idle");
            this.voting.delete(v.agentId);
            this.host.goHome(v.agentId);
          }
          done();
        });
      });
    }, { arriveFacing: box.facing, within });
    this.moveUp();
  }

  private leave(agentId: string, moveUp = true): void {
    this.voting.delete(agentId);
    this.called.delete(agentId);
    this.line = this.line.filter((b) => b.agentId !== agentId);
    if (this.lead === agentId) this.lead = null;
    this.host.map.spots.release(agentId, "queue");
    if (moveUp) this.moveUp();
    if (!this.active && this.winner) {
      const w = this.winner;
      this.winner = null;
      this.after(700, () => this.result(w));
    }
  }

  /** The count is in. The last ballots drop first. */
  result(winnerId: string): void {
    if (this.active) {
      this.winner = winnerId;
      return;
    }
    const { map } = this.host;
    const poll = this.host.civic()?.getPollingPlace();
    const green = map.landmarks
      .filter((l) => /park|green|commons|square|plaza/i.test(l.type))
      .map((l) => ({ name: l.name, d: poll ? Math.hypot(l.x + l.width / 2 - poll.x, l.y + l.height / 2 - poll.y) : 0 }))
      .sort((a, b) => a.d - b.d)[0]?.name;
    const gather = Boolean(green) && !reducedMotion();
    this.host.residents().forEach((b, i) => {
      if (this.host.busy(b.agentId) || b.isIndoors()) return;
      this.after(140 * i, () => {
        if (!b.active) return;
        const stance = b.getStance();
        if (stance.undecided || stance.optionId !== winnerId) {
          b.playGesture(i % 3 === 0 ? "glance" : "think");
          return;
        }
        if (!gather || !green) return b.playGesture("glad");
        this.host.borrow(b.agentId);
        const seat = map.spots.reserve(green, b.agentId, ["lawn", "bench", "table"], { kind: "chat" });
        b.moveToPosition(seat.x, seat.y, () => {
          if (!b.active) return;
          b.playGesture("cheer");
          this.after(5200, () => {
            map.spots.release(b.agentId, "chat");
            if (b.active && !this.host.busy(b.agentId)) this.host.goHome(b.agentId);
          });
        }, { arriveFacing: "down" });
      });
    });
  }

  reset(): void {
    for (const t of this.timers) t.remove(false);
    this.timers.clear();
    this.line = [];
    this.places = null;
    this.atBox = null;
    this.voting.clear();
    this.called.clear();
    this.lead = null;
    this.winner = null;
  }
}
