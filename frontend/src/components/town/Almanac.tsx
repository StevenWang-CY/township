/**
 * Almanac — the strip along the foot of the page that plays the recording.
 *
 * Play, the scene before and the scene after, the river, the hour, and how
 * fast. Space plays and pauses from anywhere on the page.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useWs } from "../../context/WebSocketContext";
import { useEngine, usePlayback } from "../../demo/DemoPlayerContext";
import { REPO_URL } from "../../demo/demoMode";
import type { EngineView, ReplayEngine } from "../../demo/engine";
import { DEMO_SPEEDS } from "../../demo/pacing";
import { useLayerStack } from "../../hooks/useLayerStack";
import type { WsState } from "../../hooks/useWebSocket";
import { useScenario } from "../../hooks/useScenario";
import { useIsPhone } from "../../lib/breakpoints";
import { formatDate, formatDay } from "../../lib/calendar";
import { isInteractiveTarget } from "../../lib/interactiveTarget";
import { shallow } from "../../lib/store";
import { isScene } from "../../lib/story/types";
import Icon from "../Icon";
import { clockWords } from "../person/words";
import River from "./River";

const controls = (v: EngineView) => ({
  ready: v.ready, error: v.error, playing: v.playing, ended: v.ended, buffering: v.buffering, speed: v.speed, mode: v.mode, cut: v.story !== null, town: v.town,
});
const NONE = { ready: false, error: null as string | null, playing: false, ended: false, buffering: false, speed: 1, mode: "story", cut: false, town: null as string | null };

const hourOf = (s: WsState) => ({
  date: s.calendar?.date ?? null, day: s.calendar, hour: s.worldClock.hour, minute: s.worldClock.minute,
});

/** The scene before or after this moment. Going back first returns to the
 *  start of the scene we are in. */
function sceneFrom(engine: ReplayEngine, dir: 1 | -1): void {
  const { timing, view } = engine;
  if (!timing?.story) return engine.seekToTime(view.time + dir * 15_000);
  const scenes = timing.placed.filter((p) => isScene(p.step));
  const to = dir > 0 ? scenes.find((p) => p.start > view.time + 200) : [...scenes].reverse().find((p) => p.start < view.time - 2500);
  if (to) engine.seekToStep(to.index);
  else engine.seekToTime(dir > 0 ? timing.ms : 0);
}

function Readout() {
  const { date, day, hour, minute } = useWs(hourOf, shallow);
  const phone = useIsPhone();
  if (phone) return null;
  const when = formatDate(date, { weekday: true }) ?? (day ? formatDay(day) : null);
  return <p className="almanac-when num">{when && <strong>{when}</strong>}<span>{clockWords(hour, minute)}</span></p>;
}

/** A day may take this long to arrive before anybody is told about it. */
const LATE_MS = 1200;

/** The day we are waiting for has not come yet. */
function Late({ lost }: { lost: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), LATE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="almanac-late" role="status">
      {late && <p>{lost ? "No connection. Waiting for the next day." : "The next day is on its way."}</p>}
    </div>
  );
}

/** Which recording, and how much of it. */
function Choices({ engine, mode, cut }: { engine: ReplayEngine; mode: string; cut: boolean }) {
  const scen = useScenario();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useLayerStack(open, () => { setOpen(false); button.current?.focus(); });
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  if (scen.demoFeeds.length < 2 && !cut && mode === "story") return null;
  return (
    <div className="choices" ref={box}>
      <button ref={button} type="button" className="btn btn--quiet btn--icon" aria-label="What to watch" title="What to watch" aria-expanded={open} aria-controls="almanac-choices" onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      {open && (
        <div id="almanac-choices" className="sheet sheet--float choices-sheet" role="group" aria-label="What to watch">
          {(cut || mode === "record") && (
            <fieldset>
              <legend>How much of it</legend>
              <label><input type="radio" name="mode" checked={mode === "story"} onChange={() => void engine.setMode("story")} /> <span>The story<small>The talks that changed something, start to finish</small></span></label>
              <label><input type="radio" name="mode" checked={mode === "record"} onChange={() => void engine.setMode("record")} /> <span>Everything<small>Every talk and headline, in the order they happened</small></span></label>
            </fieldset>
          )}
          {scen.demoFeeds.length > 1 && (
            <label className="choices-feed">
              <span>Recording</span>
              {/* Another recording is another replay: the page starts over. */}
              <select
                className="input" aria-label="Recording" value={scen.demoFeed?.id ?? scen.demoFeeds[0].id}
                onChange={(e) => {
                  const url = new URL(window.location.href);
                  url.searchParams.set("feed", e.target.value);
                  window.location.assign(url.toString());
                }}
              >
                {scen.demoFeeds.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

/** Space, and the arrows, from anywhere that is not a control. */
function useKeys(engine: ReplayEngine | null, ready: boolean): void {
  useEffect(() => {
    if (!engine || !ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isInteractiveTarget(e.target)) return;
      const act: Record<string, () => void> = {
        " ": () => (engine.view.playing ? engine.pause() : engine.play()),
        ArrowRight: () => sceneFrom(engine, 1),
        ArrowLeft: () => sceneFrom(engine, -1),
      };
      if (!act[e.key]) return;
      e.preventDefault();
      act[e.key]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine, ready]);
}

export default function Almanac({ plain = false, children }: { plain?: boolean; children?: ReactNode }) {
  const engine = useEngine();
  const v = usePlayback(controls, NONE as ReturnType<typeof controls>, shallow);
  const phone = useIsPhone();
  useKeys(engine, v.ready);
  if (!engine) return null;

  if (v.error && !v.ready) {
    return (
      <div className="almanac almanac--note" role="alert">
        <p>This recording could not be opened. Load the page again, or <a href={REPO_URL} target="_blank" rel="noreferrer">run Township on your own computer</a>.</p>
      </div>
    );
  }
  if (!v.ready) return <div className="almanac almanac--note" role="status"><p>Opening the recording…</p></div>;

  const label = v.ended ? "Play it again" : v.playing ? "Pause" : "Play";
  return (
    <div className="almanac" role="group" aria-label="The recording" data-buffering={v.buffering || undefined}>
      <div className="almanac-keys">
        <button type="button" className="btn btn--quiet btn--icon almanac-skip" onClick={() => sceneFrom(engine, -1)} aria-label="Scene before" title="Scene before (←)"><Icon name="previous" size={16} /></button>
        <button type="button" className="btn btn--primary almanac-play" onClick={() => (v.playing ? engine.pause() : engine.play())} aria-label={label} title={`${label} (Space)`}>
          <Icon name={v.ended ? "replay" : v.playing ? "pause" : "play"} size={17} />
        </button>
        <button type="button" className="btn btn--quiet btn--icon almanac-skip" onClick={() => sceneFrom(engine, 1)} aria-label="Scene after" title="Scene after (→)"><Icon name="next" size={16} /></button>
      </div>
      {v.buffering && <Late lost={v.error !== null} />}
      {/* Another town, or another way of telling it, has its own river. */}
      <River key={`${v.town} ${v.cut}`} engine={engine} height={phone ? 26 : 30} plain={plain} />
      <Readout />
      <div className="almanac-tail">
        <button
          type="button" className="btn btn--quiet almanac-speed num" title="How fast it plays" aria-label={`How fast it plays: ${v.speed}×`}
          onClick={() => engine.setSpeed(DEMO_SPEEDS[(DEMO_SPEEDS.indexOf(v.speed) + 1) % DEMO_SPEEDS.length])}
        >{v.speed}×</button>
        {children}
        <Choices engine={engine} mode={v.mode} cut={v.cut} />
      </div>
    </div>
  );
}
