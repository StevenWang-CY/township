/**
 * Pure campaign-calendar helpers: the day, date, weekday and beat a run is
 * on, how the HUD and the Today strip phrase them, how far the election is,
 * which phases a round has (the run's own plan first, the scenario's quick
 * plan as the fallback), and how a recorded feed splits into chapters —
 * one per campaign day when the recording carries days, one per round when
 * it does not. No Intl, no time zones: the scenario's calendar is spelled
 * out from its ISO dates so a replay reads the same everywhere.
 */
import type {
  CampaignBeat,
  RunPlanEntry,
  RunPreset,
  SimulationEvent,
  Weekday,
} from "../types/messages";
import { Count, count } from "./story/words";

/* ── The calendar the reducer keeps ─────────────────────────── */

export interface CalendarState {
  /** The campaign day as the wire numbers it — counted from the scenario's
   *  authored start, so a run trimmed to its last 3 days opens on day 19. */
  day: number;
  /** 1-based position of `day` among the run's own days (null without a
   *  plan). This is what "Day 1 of 4" reads; `day` still matches the plan. */
  dayIndex: number | null;
  /** "YYYY-MM-DD" when the wire carried it. */
  date: string | null;
  weekday: Weekday | null;
  beat: CampaignBeat | null;
  /** A named beat ("Debate night in Montclair", "Election day"). */
  label: string | null;
  /** Days in the run's plan, or null when the plan never arrived. */
  totalDays: number | null;
  preset: RunPreset | null;
}

/* ── Dates without Intl ─────────────────────────────────────── */

export const WEEKDAYS: readonly Weekday[] = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
];

const WEEKDAY_SHORT: Record<Weekday, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun",
};
const WEEKDAY_LONG: Record<Weekday, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export interface ISODateParts { year: number; month: number; day: number }

/** Strict "YYYY-MM-DD" → parts, or null for anything else (no Date parsing). */
export function parseISODate(iso: string | null | undefined): ISODateParts | null {
  if (typeof iso !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Reject Feb 30 and friends: the UTC round trip must land on the same day.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return { year, month, day };
}

function utcDays(parts: ISODateParts): number {
  return Math.round(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000);
}

/** Whole days from `fromISO` to `toISO` (positive when `to` is later). */
export function daysBetween(fromISO: string | null | undefined, toISO: string | null | undefined): number | null {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  if (!a || !b) return null;
  return utcDays(b) - utcDays(a);
}

/** The weekday of an ISO date, computed in UTC so no viewer time zone can shift it. */
export function weekdayForDate(iso: string | null | undefined): Weekday | null {
  const parts = parseISODate(iso);
  if (!parts) return null;
  // getUTCDay: 0 = Sunday … 6 = Saturday; WEEKDAYS starts on Monday.
  const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return WEEKDAYS[(dow + 6) % 7];
}

/** Any wire spelling ("Wed", "wednesday") → the canonical weekday, or null. */
export function normalizeWeekday(value: string | null | undefined): Weekday | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  return WEEKDAYS.find((w) => w === key || w.slice(0, 3) === key.slice(0, 3)) ?? null;
}

export function formatWeekday(weekday: string | null | undefined, style: "short" | "long" = "short"): string | null {
  const w = normalizeWeekday(weekday);
  if (!w) return null;
  return style === "long" ? WEEKDAY_LONG[w] : WEEKDAY_SHORT[w];
}

export interface FormatDateOptions {
  /** Prefix the weekday: true/"short" → "Wed", "long" → "Wednesday". */
  weekday?: boolean | "short" | "long";
  /** Comma after the weekday (default true): "Wed, Apr 8" vs "Wed Apr 8". */
  comma?: boolean;
  month?: "short" | "long";
}

/**
 * "2026-04-08" → "Apr 8"; with `{ weekday: true }` → "Wed, Apr 8"; with
 * `{ weekday: "long", month: "long" }` → "Wednesday, April 8". Null when the
 * date is not a real ISO day.
 */
export function formatDate(iso: string | null | undefined, opts: FormatDateOptions = {}): string | null {
  const parts = parseISODate(iso);
  if (!parts) return null;
  const month = (opts.month === "long" ? MONTH_LONG : MONTH_SHORT)[parts.month - 1];
  const core = `${month} ${parts.day}`;
  if (!opts.weekday) return core;
  const weekday = formatWeekday(weekdayForDate(iso), opts.weekday === "long" ? "long" : "short");
  if (!weekday) return core;
  return `${weekday}${opts.comma === false ? "" : ","} ${core}`;
}

/** "07:30" → 7 and 30. Null when it is not an hour of the day. */
export function clockTime(text: string | null | undefined): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(text?.trim() ?? "");
  const [hour, minute] = m ? [Number(m[1]), Number(m[2])] : [NaN, NaN];
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

/* ── Day, beat, progress ────────────────────────────────────── */

/** "Day 12 of 21" — the day's place in this run; "Day 19" alone when the
 *  run's plan (and so its length) is unknown. */
export function formatDay(cal: Pick<CalendarState, "day" | "dayIndex" | "totalDays"> | null | undefined): string {
  if (!cal) return "";
  const n = cal.dayIndex ?? cal.day;
  return cal.dayIndex && cal.totalDays && cal.totalDays > 0 ? `Day ${n} of ${cal.totalDays}` : `Day ${n}`;
}

const BEAT_LABELS: Record<string, string> = {
  morning: "Morning",
  midday: "Midday",
  afternoon: "Afternoon",
  evening: "Evening",
  night: "Night",
  early: "Early morning",
  late: "Late",
};

/**
 * A beat's display name. On election day the night beat is "Election
 * night" (the count), and the early one, when the polls open, is "Early
 * morning". Unknown beats are title-cased as they came.
 */
export function beatLabel(beat: string | null | undefined, opts: { electionDay?: boolean } = {}): string {
  if (!beat) return "";
  const key = beat.trim().toLowerCase();
  if (opts.electionDay && key === "night") return "Election night";
  if (BEAT_LABELS[key]) return BEAT_LABELS[key];
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]/g, " ");
}

/* ── Labels inside a sentence ───────────────────────────────── */

/** A label in the middle of a sentence: "debate night in Montclair". A
 *  weekday, an abbreviation or a name of two words keeps its capital. */
export function inSentence(label: string): string {
  const [first, second = ""] = label.split(" ");
  const named = (normalizeWeekday(first) !== null && /day$/i.test(first)) || /^[A-Z][a-z]*(?:[A-Z]|-?\d)/.test(first) || /^[A-Z]/.test(second);
  return named ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

/** Something that happened in town, by its label: "the town hall at the
 *  village hall". */
export function theEvent(label: string): string {
  const said = inSentence(label);
  return /^(?:the|an?|our|their)\s/i.test(said) ? said : `the ${said}`;
}

/* ── The election on the calendar ───────────────────────────── */

/** Days from the calendar's date to election day (negative afterwards). */
export function daysUntilElection(cal: Pick<CalendarState, "date"> | null | undefined, electionDate: string | null | undefined): number | null {
  if (!cal?.date || !electionDate) return null;
  return daysBetween(cal.date, electionDate);
}

/** "Election day in four days" · "Election day tomorrow" · "Election day" ·
 *  "The morning after" · "Three days after the election" — or null. A policy
 *  vote passes its own words: `{ label: "The vote is", on: "The day of the
 *  vote", after: "vote" }`. */
export function electionCountdown(
  cal: Pick<CalendarState, "date"> | null | undefined,
  electionDate: string | null | undefined,
  words: { label?: string; on?: string; after?: string } = {},
): string | null {
  const d = daysUntilElection(cal, electionDate);
  if (d === null) return null;
  const label = words.label ?? "Election day";
  const after = words.after ?? "election";
  if (d > 1) return `${label} in ${count(d)} days`;
  if (d === 1) return `${label} tomorrow`;
  if (d === 0) return words.on ?? label;
  if (d === -1) return "The morning after";
  return `${Count(-d)} days after the ${after}`;
}

/** Why a run stopped early, in words: "It stopped at the spending limit, on day
 *  12." `day` is the day of the run, counted from its first. */
export function stoppedReasonText(reason: string | null | undefined, day?: number | null): string | null {
  if (!reason) return null;
  const on = day ? `on day ${count(day)}` : "";
  if (reason === "budget") return `It stopped at the spending limit${on && `, ${on}`}.`;
  if (reason === "signed_out") return `It stopped${on && ` ${on}`}, because nobody is signed in to Claude on the server.`;
  if (reason === "error") return `Something went wrong${on && ` ${on}`}, and it stopped there.`;
  return `It was stopped early${on && `, ${on}`}.`;
}

/** A model's pause, in its own words; null for a plain user pause. */
export function pausedNotice(reason: string | null | undefined): string | null {
  if (!reason || reason === "paused") return null;
  return `Waiting for the model: ${reason}`;
}

/* ── Plans ──────────────────────────────────────────────────── */

/** The run's distinct campaign days, ascending (empty without a calendar). */
export function planDays(plan: ReadonlyArray<RunPlanEntry> | null | undefined): number[] {
  const days = new Set<number>();
  for (const r of plan ?? []) if (typeof r.day === "number") days.add(r.day);
  return [...days].sort((a, b) => a - b);
}

/** Distinct campaign days in a run plan, or null when the plan has none. */
export function totalDaysOf(plan: ReadonlyArray<RunPlanEntry> | null | undefined): number | null {
  const n = planDays(plan).length;
  return n > 0 ? n : null;
}

/** 1-based place of `day` among the run's days ("Day 1 of 4" for authored
 *  day 19 of a run trimmed to its last four), or null when unknown. */
export function dayOrdinal(plan: ReadonlyArray<RunPlanEntry> | null | undefined, day: number | null | undefined): number | null {
  if (typeof day !== "number") return null;
  const i = planDays(plan).indexOf(day);
  return i >= 0 ? i + 1 : null;
}

/* ── Chapters of a recording ────────────────────────────────── */

/** A tick on the replay timeline: a campaign day, or a round when the
 *  recording predates the calendar. */
export interface DayChapter {
  kind: "day" | "round";
  /** The chapter's first round (unique per chapter either way). */
  round: number;
  /** Index of the chapter's first round_started in the feed. */
  index: number;
  /** In-world clock at that round (first world_clock_tick after it). */
  hour: number | null;
  minute: number | null;
  /** The wire's day number (authored numbering) — matches plan entries. */
  day: number | null;
  /** 1-based place among the recording's days — what the tick is called. */
  dayIndex: number | null;
  date: string | null;
  weekday: Weekday | null;
  /** The day's first labelled beat ("Saturday market in Dover"). */
  label: string | null;
}

/** The first clock tick after `i`, up to the next round_started — or, for a
 *  day chapter, up to the first round_started of another day. */
function clockAfter(events: SimulationEvent[], i: number, day: number | null): { hour: number | null; minute: number | null } {
  for (let j = i + 1; j < events.length; j++) {
    const e = events[j];
    if (e.type === "round_started" && (day === null || e.day !== day)) break;
    if (e.type === "world_clock_tick") return { hour: e.hour, minute: e.minute };
  }
  return { hour: null, minute: null };
}

/**
 * Chapters of a feed. When any round_started carries a day, one chapter
 * per day at the index of the day's first round; otherwise one per round
 * (multi-town runs emit round_started once per town — the first occurrence
 * of each round or day is the chapter).
 */
export function chaptersByDay(events: SimulationEvent[]): DayChapter[] {
  const dayMode = events.some((e) => e.type === "round_started" && typeof e.day === "number");
  const out: DayChapter[] = [];
  const seen = new Map<number, DayChapter>();
  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.type !== "round_started") continue;
    if (dayMode) {
      if (typeof evt.day !== "number") continue;
      const existing = seen.get(evt.day);
      if (existing) {
        if (!existing.label && evt.label) existing.label = evt.label;
        continue;
      }
      const clock = clockAfter(events, i, evt.day);
      const chapter: DayChapter = {
        kind: "day",
        round: evt.round,
        index: i,
        hour: clock.hour,
        minute: clock.minute,
        day: evt.day,
        dayIndex: seen.size + 1,
        date: evt.date ?? null,
        weekday: normalizeWeekday(evt.weekday) ?? weekdayForDate(evt.date),
        label: evt.label ?? null,
      };
      seen.set(evt.day, chapter);
      out.push(chapter);
    } else {
      if (seen.has(evt.round)) continue;
      const clock = clockAfter(events, i, null);
      const chapter: DayChapter = {
        kind: "round",
        round: evt.round,
        index: i,
        hour: clock.hour,
        minute: clock.minute,
        day: null,
        dayIndex: null,
        date: null,
        weekday: null,
        label: null,
      };
      seen.set(evt.round, chapter);
      out.push(chapter);
    }
  }
  return out;
}

