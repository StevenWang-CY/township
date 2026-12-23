/**
 * lineup — who moved whom, town by town.
 *
 * Every change of mind the record puts down to a person is a thread from the
 * one who said it to the one who moved. The people at either end stand in a
 * line, arranged so that threads stay short, and anyone the threads never
 * touched is left out: with eighty residents, that is what keeps it legible.
 * Pure module.
 */
import type { MindChange } from "../../../lib/selectors";

export interface Tie {
  /** The change it explains. */
  change: MindChange;
  from: string;
  to: string;
  /** How much the record credits it, 0..1. */
  weight: number;
  /** The heaviest cause of its change, rather than one of several. */
  main: boolean;
}

export function tiesOf(changes: readonly MindChange[]): Tie[] {
  const out: Tie[] = [];
  for (const change of changes) {
    // Somebody they had been near is not somebody they said moved them.
    if (change.derived) continue;
    let main = true;
    const seen = new Set<string>();
    for (const c of change.causes) {
      if (!c.agentId || c.way === "against" || seen.has(c.agentId)) continue;
      seen.add(c.agentId);
      out.push({ change, from: c.agentId, to: change.agentId, weight: c.weight, main });
      main = false;
    }
  }
  return out;
}

export interface Lineup {
  town: string;
  /** Left to right. */
  people: string[];
  ties: Tie[];
}

/** Total length of thread, in places along the line. */
function stretch(order: ReadonlyMap<string, number>, ties: readonly Tie[]): number {
  let sum = 0;
  for (const t of ties) sum += Math.abs((order.get(t.from) ?? 0) - (order.get(t.to) ?? 0));
  return sum;
}

/** Swap neighbours in the line for as long as it shortens the threads. */
function arrange(people: string[], ties: readonly Tie[]): string[] {
  const line = [...people];
  const at = new Map(line.map((id, i) => [id, i]));
  let best = stretch(at, ties);
  for (let pass = 0; pass < 12; pass++) {
    let better = false;
    for (let i = 0; i < line.length; i++) {
      for (let j = i + 1; j < line.length; j++) {
        const swap = () => {
          [line[i], line[j]] = [line[j], line[i]];
          at.set(line[i], i);
          at.set(line[j], j);
        };
        swap();
        const now = stretch(at, ties);
        if (now < best) {
          best = now;
          better = true;
        } else swap();
      }
    }
    if (!better) break;
  }
  return line;
}

/** One line per town, in the scenario's order. A thread belongs to the town
 *  of whoever it moved; a visitor who moved them stands in that line too. */
export function lineupsOf(ties: readonly Tie[], towns: readonly string[]): Lineup[] {
  return towns.map((town) => {
    const here = ties.filter((t) => t.change.town === town);
    const people: string[] = [];
    for (const t of here) for (const id of [t.from, t.to]) if (!people.includes(id)) people.push(id);
    return { town, people: arrange(people, here), ties: here };
  }).filter((l) => l.ties.length > 0);
}

/** A thread over the heads of everyone between. `spread` separates the ends
 *  of several threads that meet at one person. */
export function overhead(x1: number, x2: number, ground: number, ceiling: number): string {
  const rise = Math.min(ground - ceiling, 20 + Math.abs(x2 - x1) * 0.46);
  const y = ground - rise * 1.32;
  const r = (v: number) => Math.round(v * 10) / 10;
  return `M${r(x1)} ${r(ground)}C${r(x1)} ${r(y)} ${r(x2)} ${r(y)} ${r(x2)} ${r(ground)}`;
}
