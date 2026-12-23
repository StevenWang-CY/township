/**
 * Director — which shot, and for how long.
 *
 * The grammar is small. Show the place, then come close. Hold on two people
 * while they talk. Lean in on the line that matters. When they part, stay
 * with the one it changed. Then step back and let the town breathe. No shot
 * is shorter than the eye needs, and nothing is ever framed that a visitor
 * did not leave the camera free for.
 */
import { reducedMotion } from "../../lib/motion";
import type { AgentSprite } from "../AgentSprite";
import type { Pt } from "../NavGrid";
import type { CameraRig } from "./CameraRig";
import type { Talk } from "./Staging";

/** Aim point above the feet: half a body, plus half of what is being said. */
const FACES = 26;
const FACE = 21;
const MIN_SHOT_MS = 2300;
/** With nothing going on, a small screen looks round this often. */
const LOOK_ROUND_MS = 12_000;

interface Shot {
  at: () => Pt;
  zoom: number;
  /** Follow the subject once framed (a slow push, someone walking). */
  half?: number;
}

export class Director {
  /** Off for stills and while a player walks the town. */
  on = true;
  private shot?: Shot;
  private next?: Shot;
  private since = -Infinity;
  private now = 0;
  private quietAt = Infinity;
  private looked = 0;

  constructor(
    private readonly rig: CameraRig,
    /** Where most people are, for a view of this size that is looking there
     *  now; null when none are out. */
    private readonly company: (room: { width: number; height: number }, from: Pt) => Pt | null = () => null,
    /** Whether there is anybody to be seen right now. */
    private readonly alone: () => boolean = () => false,
  ) {}

  /** The whole town: the opening, the space between scenes, the end. A phone
   *  has room for a street of it, and that had better be one with people. */
  town(opts: { cut?: boolean; ms?: number } = {}): void {
    this.next = undefined;
    this.shot = undefined;
    this.quietAt = Infinity;
    this.looked = this.now;
    if (this.on) this.rig.frameTown({ ...opts, near: (!this.rig.holdsTown && this.company(this.rig.span(), this.rig.view)) || undefined });
  }

  /** Everybody has walked out of a small picture: go and find them. */
  private lookRound(): void {
    if (this.shot || this.next || this.now - this.looked < LOOK_ROUND_MS || reducedMotion()) return;
    this.looked = this.now;
    if (!this.rig.holdsTown && !this.rig.moving && this.alone()) this.town({ ms: 3400 });
  }

  /** Where this is about to happen. */
  place(at: Pt): void {
    this.cue({ at: () => ({ x: at.x, y: at.y - 22 }), zoom: this.rig.size("place") });
  }

  talk(talk: Talk, opts: { cut?: boolean } = {}): void {
    const zoom = this.rig.size(talk.people.length + talk.listeners.length > 2 ? "group" : "two");
    const shot = { at: () => ({ x: talk.mid.x, y: talk.mid.y - FACES - this.rig.headroom(zoom) }), zoom };
    if (opts.cut && this.on) {
      this.shot = shot;
      this.since = this.now;
      this.rig.frame(shot.at(), zoom, { cut: true });
    } else this.cue(shot);
  }

  /** The line the whole scene was for. */
  lean(who: AgentSprite, talk: Talk): void {
    const zoom = this.rig.size("close");
    this.cue({
      at: () => ({ x: (talk.mid.x * 2 + who.x) / 3, y: talk.mid.y - FACES - this.rig.headroom(zoom) }),
      zoom, half: 0.9,
    });
  }

  /** Stay with one person. */
  close(who: AgentSprite): void {
    this.cue({ at: () => ({ x: who.x, y: who.y - FACE }), zoom: this.rig.size("close"), half: 0.5 }, true);
  }

  /** Walk along with someone at a companionable distance. */
  beside(who: AgentSprite): void {
    this.cue({ at: () => ({ x: who.x, y: who.y - FACE }), zoom: this.rig.size("group"), half: 0.45 }, true);
  }

  /** Nothing more to see here: step back once the moment has passed. */
  release(afterMs = 2600): void { this.quietAt = this.now + afterMs; }

  private cue(shot: Shot, urgent = false): void {
    this.quietAt = Infinity;
    if (!this.on) return;
    if (!urgent && this.shot && this.now - this.since < MIN_SHOT_MS) {
      this.next = shot;
      return;
    }
    this.cutTo(shot);
  }

  private cutTo(shot: Shot): void {
    const from = this.shot;
    this.next = undefined;
    this.shot = shot;
    this.since = this.now;
    // A push from the same framing is not a new shot, just a slow breath in.
    if (from && shot.half && Math.hypot(from.at().x - shot.at().x, from.at().y - shot.at().y) < 40) return;
    this.rig.frame(shot.at(), shot.zoom);
  }

  update(now: number): void {
    this.now = now;
    if (!this.on || this.rig.mode !== "story") return;
    if (this.next && now - this.since >= MIN_SHOT_MS) this.cutTo(this.next);
    if (now >= this.quietAt) return this.town();
    this.lookRound();
    const s = this.shot;
    if (s?.half) this.rig.ease(s.at(), s.zoom, s.half);
  }

  /** The visitor handed the camera back: pick the story up where it is. */
  rejoin(): void {
    if (this.shot) this.rig.frame(this.shot.at(), this.shot.zoom, { ms: 900 });
    else this.rig.frameTown({ ms: 900 });
  }

  reset(): void {
    this.shot = undefined;
    this.next = undefined;
    this.quietAt = Infinity;
    this.since = -Infinity;
  }
}
