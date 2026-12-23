/**
 * LiveTransport — the strip under a town whose campaign is running.
 *
 * Pause when this hour is over, on to the next morning, how far along the
 * campaign is, how fast one hour follows another, and stop here. Date and hour
 * are at the head of the page already. It says so when it was the provider, not
 * the visitor, who paused. The quick plan and the hosted replay never show it.
 */
import { useState, type ReactNode } from "react";
import type { SimulationStatus } from "../types/messages";
import { useIsPhone } from "../lib/breakpoints";
import { pausedNotice, type CalendarState } from "../lib/calendar";
import Icon from "./Icon";

const PACES = [1, 4, 16];

interface LiveTransportProps {
  status: SimulationStatus;
  /** The reducer's calendar (rides the socket, so it leads the polled status). */
  calendar: CalendarState | null;
  busy?: boolean;
  error?: string | null;
  onPause: () => unknown;
  onResume: () => unknown;
  onSpeed: (multiplier: number) => unknown;
  onSkipDay: () => boolean | Promise<boolean>;
  onStop: () => boolean | Promise<boolean>;
  /** More controls for the end of the strip (sound). */
  children?: ReactNode;
}

/** The end of a run, when the hour that is on is over. Nothing is lost by it, so
 *  nobody is asked twice; a campaign can go on from where it stopped. */
export function StopHere({ busy, onStop }: { busy: boolean; onStop: () => boolean | Promise<boolean> }) {
  const [stopping, setStopping] = useState(false);
  const phone = useIsPhone();
  return (
    <button
      type="button" className="btn btn--quiet" disabled={busy || stopping} aria-label={stopping ? undefined : "Stop here"} title="Stop when this hour is over. What was played is kept."
      onClick={async () => { setStopping(true); if (!await onStop()) setStopping(false); }}
    >{stopping ? "Stopping…" : phone ? "Stop" : "Stop here"}</button>
  );
}

/** A campaign that is under way (running, or paused between beats). */
export function transportVisible(status: SimulationStatus | null | undefined): status is SimulationStatus {
  return Boolean(status && status.preset === "campaign" && (status.status === "running" || status.paused));
}

/** "Day 3 of 22", and what the calendar calls it. Until its first hour
 *  arrives, or on a page opened halfway, the polled status has to do. */
function whereabouts(calendar: CalendarState | null, status: SimulationStatus): { day: string; label: string | null } {
  const day = calendar?.dayIndex ?? calendar?.day ?? status.day ?? null;
  const total = calendar?.totalDays ?? status.total_days ?? null;
  if (day === null) return { day: "The campaign is starting.", label: null };
  return { day: total ? `Day ${day} of ${total}` : `Day ${day}`, label: calendar?.label ?? status.label ?? null };
}

export default function LiveTransport({
  status, calendar, busy = false, error, onPause, onResume, onSpeed, onSkipDay, onStop, children,
}: LiveTransportProps) {
  const phone = useIsPhone();
  const paused = Boolean(status.paused);
  const waiting = pausedNotice(status.paused_reason);
  const notice = waiting ?? (paused ? "Paused" : null);
  const { day, label } = whereabouts(calendar, status);
  const progress = typeof status.progress === "number" ? Math.round(100 * Math.max(0, Math.min(1, status.progress))) : null;
  const speed = typeof status.speed === "number" ? status.speed : 1;
  const pace = PACES.reduce((best, s) => (Math.abs(s - speed) < Math.abs(best - speed) ? s : best));
  const { budget } = status;

  // Skipping reads as pending until the calendar turns over: the day it was
  // pressed on is remembered, and the button wakes with the next one.
  const [skipFrom, setSkipFrom] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const today = calendar?.day ?? status.day ?? null;
  const skipping = skipFrom !== null && (today === null || today === skipFrom);
  const skip = async () => {
    setAsking(true);
    setSkipFrom(today ?? 0);
    try {
      if (!await onSkipDay()) setSkipFrom(null);
    } catch {
      setSkipFrom(null);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="almanac almanac--live" role="group" aria-label="The campaign">
      {progress !== null && (
        <span className="live-track" role="img" aria-label={`${progress}% of the campaign has gone by`}><span style={{ width: `${progress}%` }} /></span>
      )}
      <button
        type="button" className="btn btn--primary almanac-play" disabled={busy}
        onClick={() => { void (paused ? onResume() : onPause()); }}
        aria-label={paused ? "Go on with the campaign" : "Pause when this hour is over"} title={paused ? "Go on with the campaign" : "Pause when this hour is over"}
      >
        <Icon name={paused ? "play" : "pause"} size={17} />
      </button>
      <button
        type="button" className={`btn btn--quiet${phone ? " btn--icon" : ""}`} disabled={busy || skipping || asking} onClick={() => void skip()}
        aria-label={skipping ? "On to tomorrow…" : "Next day"} title="Let the rest of today go by at once"
      >
        {!phone && <span>{skipping ? "On to tomorrow…" : "Next day"}</span>}
        <Icon name="next" size={phone ? 16 : 14} />
      </button>

      <p className="live-line"><span title={label ?? undefined}>{day}{label && !phone && <span className="live-label">{label}</span>}</span></p>

      <div className="live-notes">
        {budget && budget.limit != null && (
          <span className="live-note num" title={`${budget.calls} calls to the model so far, about $${budget.estimate_per_beat.toFixed(2)} for each hour in town`}>
            ${budget.spent.toFixed(2)} of ${budget.limit.toFixed(2)}
          </span>
        )}
        {notice && <span className={`live-note${waiting ? " live-note--line" : ""}`} role="status">{notice}</span>}
        {error && <span className="live-error" role="alert">{error}</span>}
      </div>
      <div className="almanac-tail">
        <button
          type="button" className="btn btn--quiet almanac-speed num" disabled={busy} title="How fast the hours pass" aria-label={`How fast the hours pass: ${pace}×`}
          onClick={() => { void onSpeed(PACES[(PACES.indexOf(pace) + 1) % PACES.length]); }}
        >{pace}×</button>
        <StopHere busy={busy} onStop={onStop} />
        {children}
      </div>
    </div>
  );
}
