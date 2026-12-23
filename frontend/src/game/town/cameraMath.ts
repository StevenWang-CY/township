/**
 * cameraMath — the camera's arithmetic, without the camera.
 *
 * Springs that settle the same way at 30 and 120 frames a second, the
 * smooth zoom-and-pan path of van Wijk and Nuij (pull back, travel, come
 * close), and the framing rules: whole device pixels at rest, the subject in
 * the middle of what the interface leaves uncovered, never past the land.
 */
export interface Pt { x: number; y: number }
export interface View extends Pt {
  /** Device pixels per world pixel. */
  zoom: number;
}
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Box { width: number; height: number }

/** Exact critically damped spring; `half` is the half-life in seconds. */
export class Spring {
  velocity = 0;
  constructor(public value: number) {}

  step(goal: number, half: number, dt: number): number {
    const y = (2 * Math.LN2) / Math.max(1e-3, half);
    const j0 = this.value - goal;
    const j1 = this.velocity + j0 * y;
    const e = Math.exp(-y * dt);
    this.value = e * (j0 + j1 * dt) + goal;
    this.velocity = e * (this.velocity - j1 * y * dt);
    return this.value;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/**
 * Zoom levels a pixel can live at: whole device pixels per texel, with half
 * steps allowed on dense screens where the unevenness cannot be seen.
 */
export function crispZoom(zoom: number, dpr: number, mode: "near" | "down" | "up" = "near"): number {
  const step = dpr >= 1.5 ? 0.5 : 1;
  const n = zoom / step;
  const k = mode === "down" ? Math.floor(n + 0.02) : mode === "up" ? Math.ceil(n - 0.02) : Math.round(n);
  return Math.max(1, k * step);
}

/** The part of the canvas the interface leaves uncovered, in canvas pixels. */
export function clearArea(canvas: Box, insets: Insets): { x: number; y: number; width: number; height: number } {
  const width = Math.max(canvas.width * 0.3, canvas.width - insets.left - insets.right);
  const height = Math.max(canvas.height * 0.3, canvas.height - insets.top - insets.bottom);
  return {
    x: Math.min(insets.left, canvas.width - width),
    y: Math.min(insets.top, canvas.height - height),
    width,
    height,
  };
}

/** Widest shot: the whole town if it fits, never coarser than one texel per
 *  pixel, and never so wide on a tall phone that the town becomes a strip. */
export function wideZoom(world: Box, clear: Box, dpr: number): number {
  const fit = Math.min(clear.width / world.width, clear.height / world.height);
  const fill = Math.max(clear.width / world.width, clear.height / world.height);
  if (fit < fill * 0.62) return crispZoom(Math.max(fill, 1.5 * dpr), dpr, "near");
  return crispZoom(fit * 1.03, dpr, "down");
}

/** Behind a title page: close enough to see in at the windows, and the town
 *  runs off the page on every side. */
export function coverZoom(world: Box, clear: Box, dpr: number): number {
  const fill = Math.max(clear.width / world.width, clear.height / world.height);
  return Math.max(wideZoom(world, clear, dpr), crispZoom(fill * 1.06, dpr, "up"));
}

/** Keep the view on the land: centred when it is wider than the world,
 *  otherwise no more than `slack` px past the edge. */
export function clampView(view: View, world: Box, clear: Box, slack: number): View {
  const axis = (at: number, size: number, span: number) => {
    const half = span / 2 / view.zoom;
    if (half * 2 >= size + slack * 2) return size / 2;
    return Math.max(half - slack, Math.min(size + slack - half, at));
  };
  return { x: axis(view.x, world.width, clear.width), y: axis(view.y, world.height, clear.height), zoom: view.zoom };
}

/**
 * The most natural way from one framing to another: pull back just far
 * enough that the journey never rushes past, travel, and come close again.
 * Returns the framing at `t` in 0..1 and the path's own length, which makes
 * a good duration.
 */
export function glide(a: View, b: View, viewWidth: number, curve = 1.25): { length: number; at(t: number): View } {
  const w0 = viewWidth / a.zoom;
  const w1 = viewWidth / b.zoom;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const u1 = Math.hypot(dx, dy);
  if (u1 < 1e-3) {
    const s = Math.log(w1 / w0) / curve;
    return {
      length: Math.abs(s),
      at: (t) => ({ x: b.x, y: b.y, zoom: viewWidth / (w0 * Math.exp(curve * t * s)) }),
    };
  }
  const p2 = curve * curve;
  const p4 = p2 * p2;
  const b0 = (w1 * w1 - w0 * w0 + p4 * u1 * u1) / (2 * w0 * p2 * u1);
  const b1 = (w1 * w1 - w0 * w0 - p4 * u1 * u1) / (2 * w1 * p2 * u1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const length = (r1 - r0) / curve;
  return {
    length,
    at: (t) => {
      if (t <= 0) return { ...a };
      if (t >= 1) return { ...b };
      const s = t * length;
      const cosh = Math.cosh(r0);
      const u = (w0 / (p2 * u1)) * (cosh * Math.tanh(curve * s + r0) - Math.sinh(r0));
      const w = (w0 * cosh) / Math.cosh(curve * s + r0);
      return { x: a.x + u * dx, y: a.y + u * dy, zoom: viewWidth / w };
    },
  };
}

export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** This far to travel, in world px, is worth one person's weight less. */
const FAR = 40;

/** Two lines of speech, whose they are, the tail, and the air over them: CSS px. */
const WORDS = 116;
/** From a face up to the crown, and down past the feet: world px. */
const CROWN = 9;
const FEET = 30;

/** Half of a big picture has room for words over a face in the middle of it. Of
 *  a low one, a phone on its side, half is not enough: this much lower the face
 *  has to be, in world px, and never so low that the feet are gone. */
export function headroom(height: number, zoom: number): number {
  const half = height / 2;
  return Math.max(0, Math.min(WORDS + CROWN * zoom - half, half - FEET * zoom)) / zoom;
}

/** The middle of the best company a view of this size could have, not too far
 *  from where it is looking already. */
export function gathering(people: ReadonlyArray<Pt & { weight: number }>, room: Box, from?: Pt): Pt | null {
  // Short of the edges, where there is only half of anybody.
  const [dx, dy] = [room.width * 0.4, room.height * 0.4];
  let best: { worth: number; x: number; y: number } | null = null;
  for (const c of people) {
    const near = people.filter((p) => Math.abs(p.x - c.x) <= dx && Math.abs(p.y - c.y) <= dy);
    const weight = near.reduce((sum, p) => sum + p.weight, 0);
    const x = near.reduce((sum, p) => sum + p.x * p.weight, 0) / weight;
    const y = near.reduce((sum, p) => sum + p.y * p.weight, 0) / weight;
    const worth = weight - (from ? Math.hypot(x - from.x, y - from.y) / FAR : 0);
    if (!best || worth > best.worth) best = { worth, x, y };
  }
  return best && { x: best.x, y: best.y };
}
