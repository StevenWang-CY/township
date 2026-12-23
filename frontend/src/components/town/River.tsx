/**
 * River — where we are in the recording, and how the town has leaned so far.
 *
 * The bed runs the length of the recording. The river is drawn only as far
 * as anyone has watched: what is ahead is blank paper, with the days marked
 * on it (or, in a recording of a single day, its hours). A face sits where
 * somebody changed their mind.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView, ReplayEngine } from "../../demo/engine";
import { TURN_AT } from "../../demo/score";
import { useScenario } from "../../hooks/useScenario";
import { formatDate, formatWeekday, weekdayForDate } from "../../lib/calendar";
import { typeset } from "../../lib/story/cut";
import { isScene } from "../../lib/story/types";
import { clockWords } from "../person/words";
import { Face } from "./bits";
import { heading } from "./knit";
import { bandOrder, bandPath, bandsOf, datesUnder, thin, type Dated, type RiverPoint } from "./riverMath";

/** While dragging, the town follows the finger this often. */
const SCRUB_MS = 110;
const STEP_MS = 5000;

const storyOf = (v: EngineView) => v.story;
const lengthOf = (v: EngineView) => v.ms;
const durationOf = (v: EngineView) => v.duration;
const chaptersOf = (v: EngineView) => v.chapters;

/** Where a day, or an hour of the only day, begins. */
/** A day, or an hour: its label goes under the bed, its name above. */
interface Mark extends Dated {
  t: number;
  name: string;
  date: string | null;
  title: string;
  mark?: string;
}

const hourOf = (hour: number, minute: number) => clockWords(hour, minute).replace(":00", "");

/** The width of an element, as it is laid out. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.round(el.clientWidth));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

const Bed = memo(function Bed({ points, ms, width, height }: { points: RiverPoint[]; ms: number; width: number; height: number }) {
  const { optionIds, undecidedId, optionColor } = useScenario();
  const paths = useMemo(() => {
    if (points.length === 0 || width < 8 || ms <= 0) return [];
    const order = bandOrder(optionIds, undecidedId, points);
    return bandsOf(points, order, ms, Math.min(900, Math.round(width / 1.5))).map((b) => ({ id: b.id, d: bandPath(b, width, height) }));
  }, [points, ms, width, height, optionIds, undecidedId]);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      {paths.map((p) => (
        p.id === undecidedId
          ? <path key={p.id} d={p.d} className="river-water" fill="url(#river-engraving)" />
          : <path key={p.id} d={p.d} className="river-bank" fill={optionColor(p.id)} />
      ))}
    </svg>
  );
});

/** `plain` where the page above already draws how people leaned: then this is
 *  only a line with the days on it. */
export default function River({ engine, height = 30, plain = false }: { engine: ReplayEngine; height?: number; plain?: boolean }) {
  const [ref, width] = useWidth();
  const story = usePlayback(storyOf, null);
  const ms = usePlayback(lengthOf, 0);
  const duration = usePlayback(durationOf, 0);
  const chapters = usePlayback(chaptersOf, []);
  const slider = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  /** Nothing has been watched past where we come in. */
  const [farthest, setFarthest] = useState(() => (engine.view.ms > 0 ? engine.view.time / engine.view.ms : 0));
  const drag = useRef<{ last: number; timer: number } | null>(null);
  const x = useCallback((t: number) => (ms > 0 ? (t / ms) * width : 0), [ms, width]);

  /* ── Where we are: written straight to the elements, not through React ── */

  useEffect(() => {
    const el = slider.current;
    if (!el) return;
    const show = () => {
      const { time, ms: all, position, ws } = engine.view;
      const at = all > 0 ? time / all : 0;
      el.style.setProperty("--at", `${(at * 100).toFixed(3)}%`);
      el.setAttribute("aria-valuenow", String(position));
      const when = formatDate(ws.calendar?.date, { weekday: "long", month: "long" });
      el.setAttribute("aria-valuetext", [when, clockWords(ws.worldClock.hour, ws.worldClock.minute)].filter(Boolean).join(", "));
      setFarthest((f) => (at > f + 0.0015 || (at > f && at >= 1) ? at : f));
    };
    show();
    return engine.subscribe(show);
  }, [engine]);

  /* ── What is drawn on the bed ─────────────────────────────── */

  const points = useMemo<RiverPoint[]>(() => {
    const score = engine.timing;
    return story && score ? story.river.map((p) => ({ t: score.timeAt(p.at), counts: p.counts })) : [];
    // `ms` changes with the score the times come from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, story, ms]);

  const marks = useMemo<Mark[]>(() => {
    const score = engine.timing;
    if (!score || width === 0) return [];
    const at = (index: number) => { const t = score.timeAt(index); return { t, x: x(t) }; };
    if (chapters[0]?.kind === "round") {
      return chapters.map((c, i) => {
        const name = c.hour === null ? `Part ${c.round + 1}` : clockWords(c.hour, c.minute ?? 0);
        return { ...at(c.index), name, label: c.hour === null ? name : hourOf(c.hour, c.minute ?? 0), date: null, title: "", must: i === 0 };
      });
    }
    const list = story?.days ?? chapters.map((c) => ({ at: c.index, day: c.dayIndex ?? c.day ?? 1, date: c.date, title: c.label ?? "", mark: undefined }));
    return list.map((d, i) => {
      const n = d.date ? Number(d.date.slice(8)) : d.day;
      return {
        ...at(d.at), label: String(n), month: d.date ? formatDate(d.date)?.split(" ")[0] ?? null : null, name: formatDate(d.date, { weekday: true }) ?? `Day ${d.day}`, date: d.date, title: d.title,
        must: i === 0 || d.mark === "election" || d.mark === "debate", mark: d.mark,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, story, chapters, width, ms, x]);

  const turns = useMemo(() => {
    const score = engine.timing;
    if (!story || !score) return [];
    return thin(score.placed.flatMap((p) => (p.step.kind === "turn" ? [{ x: x(p.start + p.step.ms * TURN_AT), index: p.index, step: p.step }] : [])), 21);
  }, [engine, story, x]);

  /* ── Moving through it ────────────────────────────────────── */

  const timeOf = (e: PointerEvent | MouseEvent) => {
    const box = slider.current?.getBoundingClientRect();
    if (!box) return 0;
    return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * ms;
  };
  const scrub = (t: number, now = false) => {
    const d = drag.current;
    window.clearTimeout(d?.timer);
    const wait = d && !now ? Math.max(0, SCRUB_MS - (performance.now() - d.last)) : 0;
    const go = () => {
      if (drag.current) drag.current.last = performance.now();
      engine.seekToTime(t);
    };
    if (wait === 0) go();
    else if (d) d.timer = window.setTimeout(go, wait);
  };
  const press = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { last: 0, timer: 0 };
    scrub(timeOf(e));
  };
  const slide = (e: PointerEvent<HTMLDivElement>) => {
    const t = timeOf(e);
    setHover({ x: x(t), t });
    if (drag.current) scrub(t);
  };
  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    scrub(timeOf(e), true);
    drag.current = null;
  };

  /** Arrow keys always move: past the next thing that happens if five
   *  seconds of a long pause would show nothing new. */
  const nudge = (by: number) => {
    const { time, position } = engine.view;
    engine.seekToTime(time + by);
    if (engine.view.position === position) engine.seekTo(position + Math.sign(by));
  };
  const onKey = (e: KeyboardEvent) => {
    const { time } = engine.view;
    const goDay = (dir: 1 | -1) => {
      const list = dir > 0 ? marks.filter((d) => d.t > time + 1) : marks.filter((d) => d.t < time - 400).reverse();
      if (list[0]) engine.seekToTime(list[0].t);
    };
    const act: Record<string, () => void> = {
      ArrowRight: () => nudge(STEP_MS), ArrowUp: () => nudge(STEP_MS), ArrowLeft: () => nudge(-STEP_MS), ArrowDown: () => nudge(-STEP_MS),
      PageUp: () => goDay(1), PageDown: () => goDay(-1), Home: () => engine.seekTo(0), End: () => engine.seekTo(duration),
    };
    if (!act[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    act[e.key]();
  };

  const seen = farthest * width;
  const spot = useMemo(() => {
    if (!hover) return null;
    const mark = [...marks].reverse().find((d) => d.t <= hover.t + 1);
    const placed = story ? engine.timing?.stepAt(hover.t) : null;
    const known = placed && placed.start <= farthest * ms + 1 && isScene(placed.step) ? placed.step.title : null;
    return { when: mark?.name ?? null, title: known ?? (hover.x <= seen + 1 ? mark?.title : null) };
  }, [hover, marks, story, engine, farthest, ms, seen]);
  const labelled = useMemo(() => datesUnder(marks), [marks]);

  return (
    <div className={`river${plain ? " river--plain" : ""}`} ref={ref} style={{ "--river-h": `${plain ? 8 : height}px` } as CSSProperties}>
      {/* The undecided are water, engraved the way old maps draw it. */}
      <svg className="river-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <pattern id="river-engraving" width="16" height="7" patternUnits="userSpaceOnUse">
          <rect width="16" height="7" className="river-water-ground" />
          <path d="M0 2.5q4-2.4 8 0t8 0M-8 6q4-2.4 8 0t8 0 8 0" className="river-water-line" />
        </pattern>
      </svg>
      <div className="river-faces" aria-hidden="true">
        {!plain && turns.filter((m) => m.x <= seen + 1).map((m) => (
          <button key={m.index} type="button" tabIndex={-1} style={{ left: m.x }} title={typeset(m.step.title)} onClick={() => { engine.seekToStep(m.index); engine.play(); }}>
            <Face id={m.step.agentId} option={m.step.now} size={20} />
          </button>
        ))}
      </div>
      <div
        ref={slider} className="river-bed" role="slider" tabIndex={0} aria-label="Place in the recording"
        aria-valuemin={0} aria-valuemax={duration} aria-valuenow={0}
        onKeyDown={onKey} onPointerDown={press} onPointerMove={slide} onPointerUp={release} onPointerCancel={release}
        onPointerLeave={() => { if (!drag.current) setHover(null); }}
      >
        <div className="river-seen" style={{ width: seen }}>{!plain && <Bed points={points} ms={ms} width={width} height={height} />}</div>
        <div className="river-played">{!plain && <Bed points={points} ms={ms} width={width} height={height} />}</div>
        {marks.map((d, i) => i > 0 && <i key={i} className="river-dawn" style={{ left: d.x }} />)}
        <span className="river-now" />
        {hover && <span className="river-ghost" style={{ left: hover.x }} />}
      </div>
      <ol className="river-days" aria-hidden="true">
        {/* Days that have not loaded yet all begin at once, so their time is no key. */}
        {labelled.map((d, i) => (
          <li key={i} data-mark={d.mark} style={{ left: d.x }}>
            <button type="button" tabIndex={-1} onClick={() => engine.seekToTime(d.t)} title={[formatWeekday(weekdayForDate(d.date), "long"), d.x <= seen + 1 ? d.title : null].filter(Boolean).join(": ") || undefined}>
              {d.label}
            </button>
          </li>
        ))}
      </ol>
      {hover && spot && (spot.when || spot.title) && (
        <div className="river-tip" style={{ left: Math.max(90, Math.min(width - 90, hover.x)) }} role="presentation">
          {spot.when && <span className="num">{spot.when}</span>}{spot.title && <strong>{heading(typeset(spot.title))}</strong>}
        </div>
      )}
    </div>
  );
}
