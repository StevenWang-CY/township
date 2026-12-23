/**
 * poses — what a body can say.
 *
 * A pose is a handful of joint positions, not a picture: the painter works
 * out sleeves, hands and hems from it, so all poses fit all people. Offsets
 * are in texels; hands are relative to their shoulder (y grows downward).
 */

/** `side` is drawn facing right; the sprite flips it for left. */
export type View = "down" | "up" | "side";

export interface Hand {
  x: number;
  y: number;
  /** Drawn over the torso instead of behind it. */
  front?: boolean;
}

export interface Foot {
  /** Place along the stride (side view only). */
  x: number;
  lift: number;
}

export interface Pose {
  /** Upper body offset (+ is down): breathing, the rise and fall of a step. */
  bob?: number;
  /** Sideways weight shift of the upper body (front and back views). */
  sway?: number;
  headX?: number;
  headY?: number;
  near?: Foot;
  far?: Foot;
  left?: Hand;
  right?: Hand;
  eyes?: "open" | "closed" | "up" | "down";
  mouth?: "none" | "rest" | "open" | "smile" | "flat";
  brow?: "stern" | "worry";
  /** Arms folded across the chest. */
  fold?: boolean;
  /** Chin in hand, elbow on the other arm. */
  chin?: boolean;
  sit?: boolean;
  hold?: "paper" | "phone" | "ballot" | "book";
  /** Both feet off the ground by this much. */
  hop?: number;
  walking?: boolean;
}

export const WALK_FRAMES = 8;
/** Half the planted foot's travel, in texels: with distance-driven frames
 *  the sole stays exactly where it was set down. */
export const STRIDE = 6;
export const ELDER_STRIDE = 4;

/** Ground covered by one full walk cycle (two steps). */
export function cycleLength(elder: boolean): number {
  return (elder ? ELDER_STRIDE : STRIDE) * 4;
}

/** Eight-frame gait: each foot is planted for half the cycle and carried
 *  forward, lifted, through the other half. */
export function walkPose(frame: number, view: View, elder = false): Pose {
  const foot = (phase: number) => {
    const t = ((phase % 1) + 1) % 1;
    if (t < 0.5) return { s: 1 - 4 * t, lift: 0 };
    const u = (t - 0.5) * 2;
    return { s: -1 + 2 * u, lift: Math.sin(Math.PI * u) };
  };
  const p = frame / WALK_FRAMES;
  const a = foot(p);
  const b = foot(p + 0.5);
  // The body is highest as the legs pass each other, lowest at contact.
  const bob = elder || Math.abs(Math.cos(2 * Math.PI * p)) > 0.6 ? 0 : -1;
  if (view === "side") {
    const reach = elder ? ELDER_STRIDE : STRIDE;
    const swing = elder ? 2 : 4;
    return {
      walking: true, bob, mouth: "rest",
      near: { x: a.s * reach, lift: a.lift * (elder ? 1.4 : 2.4) },
      far: { x: b.s * reach, lift: b.lift * (elder ? 1.4 : 2.4) },
      left: { x: -a.s * swing, y: 7 - Math.abs(a.s) * 1.2, front: true },
      right: { x: -b.s * swing, y: 7 - Math.abs(b.s) * 1.2 },
    };
  }
  // Toward or away from us a stride reads as one leg reaching low while the
  // other tucks, with the hips riding over the planted foot.
  const reach = (f: { s: number; lift: number }) =>
    f.lift * (elder ? 1.6 : 3) + (f.s < 0 && f.lift < 0.2 ? 1 : 0) - (f.s > 0.6 && f.lift < 0.2 ? 0.6 : 0);
  const over = Math.sin(2 * Math.PI * p);
  const arm = (s: number, side: -1 | 1): Hand => ({
    x: s > 0.4 ? -side : 0,
    y: s > 0.4 ? 5 : s < -0.4 ? 6 : 7,
    front: s > 0.4,
  });
  return {
    walking: true, bob, sway: Math.abs(over) > 0.55 ? -Math.sign(over) : 0, mouth: "rest",
    near: { x: 0, lift: reach(a) },
    far: { x: 0, lift: reach(b) },
    left: arm(b.s, -1),
    right: arm(a.s, 1),
  };
}

const F = true;

/** The same hands with the mouth open and closed. */
const said = (p: Pose): Pose[] => [{ ...p, mouth: "open" }, { ...p, mouth: "rest" }];

export const POSES = {
  /** Breath in, breath out, blink. */
  idle: [{}, { bob: 1 }, { eyes: "closed" }],
  /** Speaking, two frames to each shape the hands make, in the order of
   *  `HANDS` (hands.ts): one up, one low, both, a flat cut, to the chest, held
   *  out, palms up, and down by the sides. */
  talk: [
    ...said({ right: { x: 2, y: 1, front: F } }),
    ...said({ right: { x: 3, y: 3, front: F } }),
    ...said({ left: { x: -2, y: 3, front: F }, right: { x: 2, y: 3, front: F } }),
    ...said({ left: { x: -3, y: 5, front: F }, right: { x: 3, y: 5, front: F } }),
    ...said({ right: { x: -5, y: 2, front: F } }),
    ...said({ right: { x: 4, y: 1, front: F } }),
    ...said({ left: { x: -2, y: 1, front: F }, right: { x: 2, y: 1, front: F }, headX: 1 }),
    ...said({}),
  ],
  /** Speaking without moving the hands: the second half of a long line. */
  speak: [{ mouth: "open" }, { mouth: "rest" }],
  nod: [{ headY: 1, eyes: "down" }, { headY: 0 }],
  shake: [{ headX: -1, mouth: "flat", brow: "stern" }, { headX: 1, mouth: "flat", brow: "stern" }],
  shrug: [
    { left: { x: -2, y: 2, front: F }, right: { x: 2, y: 2, front: F }, headX: 1, mouth: "flat", brow: "worry" },
    { left: { x: -2, y: 1, front: F }, right: { x: 2, y: 1, front: F }, headX: 1, bob: -1, mouth: "flat", brow: "worry" },
  ],
  point: [{ right: { x: 5, y: 2, front: F }, mouth: "open" }],
  fold: [{ fold: true, mouth: "flat" }, { fold: true, mouth: "flat", bob: 1 }],
  stern: [{ fold: true, mouth: "flat", brow: "stern" }, { fold: true, mouth: "flat", brow: "stern", headX: 1 }],
  think: [{ chin: true, eyes: "up", mouth: "flat" }, { chin: true, eyes: "down", mouth: "flat", bob: 1 }],
  worry: [{ chin: true, brow: "worry", mouth: "flat" }, { chin: true, brow: "worry", mouth: "flat", eyes: "down" }],
  laugh: [{ headY: -1, eyes: "closed", mouth: "open" }, { bob: 1, eyes: "closed", mouth: "open" }],
  wave: [
    { right: { x: 4, y: -5, front: F }, mouth: "smile" },
    { right: { x: 5, y: -3, front: F }, mouth: "smile" },
  ],
  cheer: [
    { left: { x: -4, y: -5, front: F }, right: { x: 4, y: -5, front: F }, mouth: "open" },
    { left: { x: -4, y: -7, front: F }, right: { x: 4, y: -7, front: F }, mouth: "open", eyes: "closed", hop: 2 },
  ],
  sit: [
    { sit: true, left: { x: 1, y: 6, front: F }, right: { x: -1, y: 6, front: F } },
    { sit: true, left: { x: 1, y: 6, front: F }, right: { x: -1, y: 6, front: F }, bob: 1 },
    { sit: true, left: { x: 1, y: 6, front: F }, right: { x: 2, y: 2, front: F }, mouth: "open" },
  ],
  read: [
    { hold: "paper", left: { x: 1, y: 3, front: F }, right: { x: -1, y: 3, front: F }, eyes: "down" },
    { hold: "paper", left: { x: 1, y: 3, front: F }, right: { x: -1, y: 2, front: F }, eyes: "down", headY: 1 },
  ],
  phone: [
    { hold: "phone", right: { x: -4, y: 3, front: F }, headY: 1, eyes: "down" },
    { hold: "phone", right: { x: -4, y: 2, front: F }, headY: 1, eyes: "down" },
  ],
  /** The paper in hand, and read once more. */
  ballot: [
    { hold: "ballot", right: { x: -2, y: 2, front: F }, eyes: "down" },
    { hold: "ballot", right: { x: -2, y: 2, front: F }, eyes: "down", bob: 1 },
  ],
  /** Held out over the slot, and into it. */
  vote: [
    { hold: "ballot", right: { x: -2, y: 1, front: F } },
    { hold: "ballot", right: { x: -3, y: 4, front: F }, headY: 1, eyes: "down" },
  ],
  pray: [{ left: { x: 4, y: 3, front: F }, right: { x: -4, y: 3, front: F }, headY: 1, eyes: "closed" }],
  slump: [{ headY: 1, bob: 1, eyes: "down", mouth: "flat", brow: "worry" }],
  /** Eyes elsewhere for a moment: gathering a thought, letting one go. */
  glance: [{ eyes: "down", headX: -1 }, { eyes: "up", headX: 1 }],
  /** Leaning in to hear. */
  listen: [{ headX: 1, mouth: "rest" }, { headX: 1, mouth: "rest", bob: 1 }, { headX: 1, eyes: "closed", mouth: "rest" }],
  glad: [{ mouth: "smile" }, { mouth: "smile", bob: 1 }, { mouth: "smile", eyes: "closed" }],
  /** Something landed: a hand to the chest. */
  moved: [{ right: { x: -5, y: 2, front: F }, eyes: "down", mouth: "flat" }, { right: { x: -5, y: 2, front: F }, eyes: "closed", mouth: "flat", bob: 1 }],
} satisfies Record<string, Pose[]>;

export type PoseName = keyof typeof POSES | "walk";

/** What a body does differently seen from the side, where the arm goes out to
 *  something that is there: over the lid of the box, and down to the slot. */
const IN_PROFILE: Partial<Record<PoseName, Pose[]>> = {
  ballot: [
    { hold: "ballot", right: { x: 0, y: 3, front: F }, eyes: "down" },
    { hold: "ballot", right: { x: 0, y: 3, front: F }, eyes: "down", bob: 1 },
  ],
  vote: [
    { hold: "ballot", right: { x: 4, y: 0, front: F } },
    { hold: "ballot", right: { x: 4, y: 3, front: F }, headY: 1, eyes: "down" },
  ],
};

export function poseFrames(name: PoseName): number {
  return name === "walk" ? WALK_FRAMES : POSES[name].length;
}

export function poseAt(name: PoseName, frame: number, view: View, elder: boolean): Pose {
  if (name === "walk") return walkPose(frame, view, elder);
  const frames = (view === "side" && IN_PROFILE[name]) || (POSES[name] as Pose[]);
  return frames[frame % frames.length];
}
