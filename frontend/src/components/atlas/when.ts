/**
 * when — days and hours, as a neighbor would say them.
 *
 * "This evening", "yesterday morning", "Thursday evening": the atlas talks
 * about time from where the replay stands, never in rounds. Pure module.
 */
import { daysBetween, formatDate, formatWeekday, weekdayForDate } from "../../lib/calendar";
import { capital, count } from "../../lib/story/words";
import { clockWords } from "../person/words";

/** A place on the campaign calendar, as much of it as is known. */
export interface Moment {
  day?: number | null;
  date?: string | null;
  beat?: string | null;
}

/** The part of the day, seen from the same day and from another. */
const PARTS: Record<string, { today: string; other: string }> = {
  early: { today: "early this morning", other: "early in the morning" },
  morning: { today: "this morning", other: "morning" },
  midday: { today: "at midday", other: "at midday" },
  afternoon: { today: "this afternoon", other: "afternoon" },
  evening: { today: "this evening", other: "evening" },
  night: { today: "tonight", other: "night" },
};

/** When something happened, seen from now. Null when the recording has no
 *  days to count in. */
export function whenWas(then: Moment | null | undefined, now: Moment | null | undefined): string | null {
  if (then?.day == null || now?.day == null) return null;
  const part = PARTS[then.beat ?? ""];
  const ago = daysBetween(then.date, now.date) ?? now.day - then.day;
  if (ago === 0) return capital(part?.today ?? "today");
  if (ago === 1) return part ? `Yesterday ${part.other}` : "Yesterday";
  const weekday = formatWeekday(weekdayForDate(then.date), "long");
  if (ago > 1 && ago < 7 && weekday) return part ? `${weekday} ${part.other}` : weekday;
  return formatDate(then.date, { month: "long" });
}

/** The caption under the map: "Saturday evening, April 4", the date in one piece. */
export function todayWords(now: Moment | null | undefined, clock: { hour: number; minute: number }): string {
  const weekday = formatWeekday(weekdayForDate(now?.date), "long");
  const date = formatDate(now?.date, { month: "long" })?.replace(" ", "\u00a0");
  if (!weekday || !date) return clockWords(clock.hour, clock.minute);
  const part = PARTS[now?.beat ?? ""];
  return `${weekday}${part ? ` ${part.other}` : ""}, ${date}`;
}

/** How far off the vote is: "ten days before the vote". */
export function voteWords(date: string | null | undefined, decisionDay: string | null | undefined): string | null {
  const days = daysBetween(date, decisionDay);
  if (days === null) return null;
  if (days === 0) return "the day of the vote";
  if (days === 1) return "the day before the vote";
  if (days === -1) return "the morning after the vote";
  return days > 0 ? `${count(days)} days before the vote` : `${count(-days)} days after the vote`;
}
