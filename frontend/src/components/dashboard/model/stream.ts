/**
 * stream — the river's geometry.
 *
 * Every resident is one thread, the same width as everyone else's. Threads
 * holding the same answer run side by side as a current; when someone changes
 * their mind their thread leaves one current and joins another, and the rest
 * close up behind it. The river is therefore always as wide as the town, and
 * how wide a current looks is exactly how many people are in it.
 *
 * Laid out day by day from the first, so the river up to any day is the same
 * drawing whether the run stopped there or went on. Pure module.
 */
import type { OpinionPoint } from "../../../lib/attribution";
import { fnv1a } from "../../../lib/hash";
import { columnOf, type Column } from "./timeline";

export interface Thread {
  id: string;
  /** The answer they came with. */
  start: string;
  /** How sure they were of it, 0..100: the sure ones stand furthest out. */
  sure: number;
  /** Where they stood once a day was over, for the days it changed. */
  moves: Array<{ column: number; to: string }>;
}

/** One thread per resident, in the roster's order. */
export function threadsOf(
  residents: ReadonlyArray<{ id: string; opinion?: { candidate?: string; confidence?: number } }>,
  history: Readonly<Record<string, readonly OpinionPoint[]>>,
  columns: readonly Column[],
  undecidedId: string,
): Thread[] {
  return residents.map((r) => {
    const points = history[r.id] ?? [];
    const first = points[0];
    let stance = (first ? first.from ?? first.candidate : r.opinion?.candidate) || undecidedId;
    const thread: Thread = { id: r.id, start: stance, sure: first?.confidence ?? r.opinion?.confidence ?? 0, moves: [] };
    let last = 0;
    for (const p of points) {
      if (p.candidate === stance) continue;
      stance = p.candidate;
      const column = Math.max(last, columnOf(columns, p));
      last = column;
      const move = thread.moves[thread.moves.length - 1];
      // Two changes in one day are one crossing: the day's, from end to end.
      if (move?.column === column) move.to = stance;
      else thread.moves.push({ column, to: stance });
    }
    return thread;
  });
}

/** Undecided runs down the middle, so whoever settles has the least water to cross. */
export function lanesFor(optionIds: readonly string[], undecidedId: string): string[] {
  const at = Math.floor(optionIds.length / 2);
  return [...optionIds.slice(0, at), undecidedId, ...optionIds.slice(at)];
}

export interface Stream {
  lanes: string[];
  threads: Thread[];
  /** Days laid out: step 0 is where people began, step n the end of day n. */
  steps: number;
  /** counts[step][lane] */
  counts: number[][];
  /** lane[thread][step], and place[thread][step] counted across the whole river. */
  lane: number[][];
  place: number[][];
}

/** Lay out everything up to and including column `now` (-1 for only the start). */
export function layOut(threads: Thread[], lanes: string[], now: number): Stream {
  const laneIndex = new Map(lanes.map((id, i) => [id, i]));
  const middle = Math.floor((lanes.length - 1) / 2);
  const laneOf = (stance: string) => laneIndex.get(stance) ?? middle;
  const current: number[][] = lanes.map(() => []);
  threads.forEach((t, i) => current[laneOf(t.start)].push(i));
  current.forEach((members, l) => {
    // Outward from the undecided: least sure nearest the middle.
    members.sort((a, b) => (l < middle ? threads[b].sure - threads[a].sure : threads[a].sure - threads[b].sure) || a - b);
  });

  const lane: number[][] = threads.map(() => []);
  const place: number[][] = threads.map(() => []);
  const counts: number[][] = [];
  const note = () => {
    let at = 0;
    current.forEach((members, l) => {
      for (const i of members) {
        lane[i].push(l);
        place[i].push(at++);
      }
    });
    counts.push(current.map((members) => members.length));
  };
  note();
  for (let column = 0; column <= now; column++) {
    const moving = threads
      .map((t, i) => ({ i, to: t.moves.find((m) => m.column === column)?.to }))
      .filter((m): m is { i: number; to: string } => m.to !== undefined)
      .map(({ i, to }) => ({ i, from: lane[i][column], to: laneOf(to), was: place[i][column] }))
      .filter((m) => m.from !== m.to)
      .sort((a, b) => a.was - b.was);
    for (const m of moving) current[m.from].splice(current[m.from].indexOf(m.i), 1);
    // They join on the side they came from, in the order they left.
    for (const m of moving) if (m.from > m.to) current[m.to].push(m.i);
    for (const m of [...moving].reverse()) if (m.from < m.to) current[m.to].unshift(m.i);
    note();
  }
  return { lanes, threads, steps: counts.length, counts, lane, place };
}

/* ── From residents to pixels ───────────────────────────────── */

export interface Bed {
  left: number;
  top: number;
  /** Width of one day. */
  day: number;
  /** Depth of one resident. */
  thread: number;
  /** Paper between two currents. */
  gap: number;
}

export function bedDepth(bed: Bed, residents: number, lanes: number): number {
  return bed.top * 2 + residents * bed.thread + (lanes - 1) * bed.gap;
}

const yAt = (bed: Bed, place: number, lane: number) => bed.top + lane * bed.gap + (place + 0.5) * bed.thread;

/** Where a day's crossings begin and end: they are over by the evening. */
export function crossing(bed: Bed, column: number): { from: number; to: number } {
  const to = bed.left + (column + 0.96) * bed.day;
  return { from: to - Math.min(bed.day * 0.86, 96), to };
}

export interface Crossing {
  id: string;
  column: number;
  from: string;
  to: string;
  d: string;
  /** Where the thread joins its new current. */
  x: number;
  y: number;
}

const n = (v: number) => String(Math.round(v * 10) / 10);

/** While a run is still going its threads stop where the pen was lifted, no
 *  two quite together. */
function loose(id: string, reach: number): number {
  return reach === 0 ? 0 : (fnv1a(id) % (reach + 1)) - reach;
}

/** One thread as runs of a single answer, with the crossings between them. */
export function drawThread(s: Stream, bed: Bed, i: number, edge: number, ragged = 0): { runs: Array<{ stance: string; d: string }>; turns: Crossing[] } {
  const { lane, place, lanes } = s;
  const runs: Array<{ stance: string; d: string }> = [];
  const turns: Crossing[] = [];
  let y = yAt(bed, place[i][0], lane[i][0]);
  let d = `M${n(bed.left)} ${n(y)}`;
  for (let step = 1; step < s.steps; step++) {
    const next = yAt(bed, place[i][step], lane[i][step]);
    if (next === y) continue;
    const { from, to } = crossing(bed, step - 1);
    const mid = n((from + to) / 2);
    const curve = `C${mid} ${n(y)} ${mid} ${n(next)} ${n(to)} ${n(next)}`;
    if (lane[i][step] === lane[i][step - 1]) {
      d += `H${n(from)}${curve}`;
    } else {
      const was = lanes[lane[i][step - 1]];
      const now = lanes[lane[i][step]];
      runs.push({ stance: was, d: `${d}H${n(from)}` });
      turns.push({ id: s.threads[i].id, column: step - 1, from: was, to: now, d: `M${n(from)} ${n(y)}${curve}`, x: to, y: next });
      d = `M${n(to)} ${n(next)}`;
    }
    y = next;
  }
  const end = Math.max(edge + loose(s.threads[i].id, ragged), turns.length > 0 ? turns[turns.length - 1].x : 0);
  runs.push({ stance: lanes[lane[i][s.steps - 1]], d: `${d}H${n(end)}` });
  return { runs, turns };
}

/** The whole river: one path per answer, and every crossing on its own. */
export function drawStream(s: Stream, bed: Bed, edge: number, ragged = 0): { weave: Array<{ stance: string; d: string }>; turns: Crossing[] } {
  const weave = new Map<string, string[]>(s.lanes.map((id) => [id, []]));
  const turns: Crossing[] = [];
  for (let i = 0; i < s.threads.length; i++) {
    const drawn = drawThread(s, bed, i, edge, ragged);
    for (const run of drawn.runs) weave.get(run.stance)?.push(run.d);
    turns.push(...drawn.turns);
  }
  return { weave: [...weave].filter(([, ds]) => ds.length > 0).map(([stance, ds]) => ({ stance, d: ds.join("") })), turns };
}

/** The middle of a current at the end of a step, for its label. */
export function currentMiddle(s: Stream, bed: Bed, step: number, lane: number): number {
  const before = s.counts[step].slice(0, lane).reduce((a, b) => a + b, 0);
  return bed.top + lane * bed.gap + (before + s.counts[step][lane] / 2) * bed.thread;
}
