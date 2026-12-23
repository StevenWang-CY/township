/**
 * timeline — the run's calendar, one column per day.
 *
 * Everything on the page that has a left and a right shares these columns. A
 * campaign has a column per day; a recording without a calendar has one per
 * hour the town stopped to think, named by its clock. Pure module.
 */
import { clockTime, formatDate } from "../../../lib/calendar";
import { count } from "../../../lib/story/words";
import type { RunPlanEntry, ScenarioRoundPlanEntry } from "../../../types/messages";
import { clockWords } from "../../person/words";

export interface Column {
  index: number;
  /** The campaign day as the wire numbers it, or null for an hour. */
  day: number | null;
  /** What people call it: day 1 of the run is day 1. */
  ordinal: number;
  date: string | null;
  /** The clock of an hour column, "13:00". */
  clock: string | null;
  rounds: number[];
  /** The day's named event, when the calendar has one ("Debate night in Montclair"). */
  label: string | null;
  /** Ballots are cast on this day. */
  votes: boolean;
}

export function columnsOf(
  runPlan: readonly RunPlanEntry[],
  scenarioPlan: readonly ScenarioRoundPlanEntry[],
  totalRounds: number,
): Column[] {
  const plan: readonly (RunPlanEntry | ScenarioRoundPlanEntry)[] = runPlan.length > 0 ? runPlan
    : scenarioPlan.length > 0 ? scenarioPlan
      : Array.from({ length: Math.max(0, totalRounds) }, (_, round) => ({ round, phases: [] }));
  const out: Column[] = [];
  for (const entry of plan) {
    const day = "day" in entry && typeof entry.day === "number" ? entry.day : null;
    const label = ("label" in entry && entry.label) || null;
    const votes = entry.phases.some((p) => p === "vote" || p === "decide" || p === "ballot");
    const last = out[out.length - 1];
    if (last && day !== null && last.day === day) {
      last.rounds.push(entry.round);
      last.label ??= label;
      last.votes ||= votes;
      continue;
    }
    out.push({
      index: out.length,
      day,
      ordinal: out.length + 1,
      date: ("date" in entry && entry.date) || null,
      clock: day === null ? entry.clock ?? null : null,
      rounds: [entry.round],
      label,
      votes,
    });
  }
  return out;
}

/** The column a moment belongs to, or -1 when the plan does not know it. */
export function columnOf(columns: readonly Column[], at: { day: number | null; round: number | null }): number {
  if (at.day !== null) {
    const i = columns.findIndex((c) => c.day === at.day);
    if (i >= 0) return i;
  }
  return at.round === null ? -1 : columns.findIndex((c) => c.rounds.includes(at.round as number));
}

/** "13:00" → "1 PM"; "07:30" → "7:30 AM". */
function hourWords(clock: string | null): string | null {
  const at = clockTime(clock);
  return at && clockWords(at.hour, at.minute).replace(":00", "");
}

/** "Wednesday, April 1" · "1 PM" · "Part 3". */
export function columnName(c: Column): string {
  return formatDate(c.date, { weekday: "long", month: "long" }) ?? hourWords(c.clock) ?? (c.day !== null ? `Day ${c.ordinal}` : `Part ${c.ordinal}`);
}

/** The short name under the river: "Apr 1" · "1 PM". */
export function columnTick(c: Column): string {
  return formatDate(c.date) ?? hourWords(c.clock) ?? String(c.ordinal);
}

/** "Day 6" · "1 PM": the day by its number, for a margin. */
export function columnShort(c: Column | undefined): string {
  return !c ? "" : c.day !== null ? `Day ${c.ordinal}` : columnName(c);
}

/** "On day six" · "By 1 PM". */
export function columnWhen(c: Column): string {
  if (c.day !== null) return `On day ${count(c.ordinal)}`;
  const clock = hourWords(c.clock);
  return clock ? `By ${clock}` : "So far";
}

