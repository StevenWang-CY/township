/**
 * riverMath — the town's mind as a river.
 *
 * The undecided are the water. Each option is a bank: as people make up
 * their minds the banks build and the river narrows. Whatever stands on
 * which side is only the scenario's order; neither bank is ahead. Pure.
 */

export interface RiverPoint {
  /** Playing time this tally holds from. */
  t: number;
  counts: Record<string, number>;
}

export interface Band {
  id: string;
  /** Upper and lower edge at each sample, 0 (top) to 1. */
  top: number[];
  bottom: number[];
}

/** Which bands there are, top to bottom, with the water in the middle. */
export function bandOrder(optionIds: string[], undecidedId: string, points: RiverPoint[]): string[] {
  const present = optionIds.filter((id) => points.some((p) => (p.counts[id] ?? 0) > 0));
  const half = Math.ceil(present.length / 2);
  return [...present.slice(0, half), undecidedId, ...present.slice(half)];
}

/** Edges of every band at `samples` evenly spaced moments of [0, ms]. A
 *  change takes a few samples to arrive, as a bank does. */
export function bandsOf(points: RiverPoint[], order: string[], ms: number, samples: number, ease = 7): Band[] {
  const n = Math.max(2, samples);
  const shares = order.map(() => new Float64Array(n));
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * ms;
    while (k + 1 < points.length && points[k + 1].t <= t) k++;
    const counts = points[k]?.counts ?? {};
    const total = order.reduce((sum, id) => sum + (counts[id] ?? 0), 0) || 1;
    order.forEach((id, b) => { shares[b][i] = (counts[id] ?? 0) / total; });
  }
  const soft = shares.map((s) => smooth(s, ease));
  const bands: Band[] = order.map((id) => ({ id, top: [], bottom: [] }));
  for (let i = 0; i < n; i++) {
    let y = 0;
    order.forEach((_, b) => {
      bands[b].top.push(y);
      y += soft[b][i];
      bands[b].bottom.push(b === order.length - 1 ? 1 : y);
    });
  }
  return bands;
}

function smooth(values: Float64Array, reach: number): Float64Array {
  if (reach <= 0) return values;
  const n = values.length;
  const sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + values[i];
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.min(reach, i, n - 1 - i);
    out[i] = (sum[i + r + 1] - sum[i - r]) / (2 * r + 1);
  }
  return out;
}

/** One band as an SVG path in a `width` by `height` box. */
export function bandPath(band: Band, width: number, height: number): string {
  const n = band.top.length;
  const x = (i: number) => ((i / (n - 1)) * width).toFixed(1);
  const y = (v: number) => (v * height).toFixed(1);
  let d = `M0 ${y(band.top[0])}`;
  for (let i = 1; i < n; i++) if (i === n - 1 || band.top[i] !== band.top[i - 1] || band.top[i] !== band.top[i + 1]) d += `L${x(i)} ${y(band.top[i])}`;
  for (let i = n - 1; i >= 0; i--) if (i === n - 1 || i === 0 || band.bottom[i] !== band.bottom[i - 1] || band.bottom[i] !== band.bottom[i + 1]) d += `L${x(i)} ${y(band.bottom[i])}`;
  return `${d}Z`;
}

/** Keep marks that would touch from being drawn on top of each other:
 *  earlier ones stay, later ones step aside. */
export function thin<T extends { x: number }>(marks: T[], gap: number): T[] {
  const out: T[] = [];
  for (const m of marks) if (out.length === 0 || m.x - out[out.length - 1].x >= gap) out.push(m);
  return out;
}

export interface Dated {
  x: number;
  label: string;
  /** The month it is in, where the label is a day of one. */
  month?: string | null;
  /** Shown however little room there is. */
  must: boolean;
}

/** About how wide a label of this many characters is set, and the gap after it. */
const room = (label: string): number => label.length * 6.4 + 9;

/** The dates that go under the river: all there is room for and the ones that
 *  matter, with the month on the first one shown of each. Without it the 16th
 *  is in whatever month the row began with. */
export function datesUnder<T extends Dated>(marks: readonly T[]): T[] {
  const kept = marks.filter((m) => m.must);
  for (const m of marks) {
    if (m.must || kept.some((k) => (k.x <= m.x ? m.x - k.x < room(k.label) : k.x - m.x < room(m.label)))) continue;
    kept.push(m);
  }
  kept.sort((a, b) => a.x - b.x);
  const out: T[] = [];
  kept.forEach((m, i) => {
    const last = out[out.length - 1];
    const label = m.month && m.month !== last?.month ? `${m.month} ${m.label}` : m.label;
    if (!m.must) {
      // The month takes room as well: this date gives way, and the next one
      // shown says it instead.
      const next = kept.slice(i + 1).find((k) => k.must);
      if ((next && next.x - m.x < room(label)) || (last && m.x - last.x < room(last.label))) return;
    }
    out.push({ ...m, label });
  });
  return out;
}
