/**
 * River — how every resident leaned, day by day.
 *
 * One thread per resident, laid side by side: the river is as wide as the
 * town, and a crossing is somebody changing their mind. In the replay the
 * river is also the page's date: drag along it and everything below follows.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useScenario } from "../../hooks/useScenario";
import { inSentence } from "../../lib/calendar";
import type { MindChange } from "../../lib/selectors";
import { capital } from "../../lib/story/words";
import { count } from "./model/counting";
import { placeFaces } from "./model/faces";
import { bedDepth, crossing, currentMiddle, drawStream, drawThread, layOut, type Bed, type Crossing, type Thread } from "./model/stream";
import { columnName, columnTick, type Column } from "./model/timeline";
import { Face } from "./people";
import RiverCaption from "./RiverCaption";
import { usePeople } from "./usePeople";
import { useRoving } from "./useRoving";
import { useWidth } from "./useWidth";
import Weave from "./Weave";

interface RiverProps {
  threads: Thread[];
  lanes: string[];
  columns: Column[];
  now: number;
  /** Nothing more is coming. */
  over: boolean;
  /** The ballots are in, and they do not add up to the figures here: this is
   *  how everyone leans, whether they voted or not. */
  counted: boolean;
  progress: number;
  changes: MindChange[];
  headlines: ReadonlyArray<{ round: number; headline: string }>;
  /** Move the whole page to the end of a day. A live run has nowhere to go. */
  onDay?: (column: number) => void;
}

/** Paper kept free on the right for the names of the currents. */
const MARGIN = 130;
/** What stands above and below the river when the page opens; whatever the
 *  window has left over is water. */
const AROUND = 660;

function River({ threads, lanes, columns, now, over, counted, progress, changes, headlines, onDay }: RiverProps) {
  const { optionColor, optionLabel, undecidedId } = useScenario();
  const { person, following, follow } = usePeople();
  const [plot, width] = useWidth<HTMLDivElement>(1200);
  const [reading, setReading] = useState<number | null>(null);
  const wide = width >= 700;

  const bed: Bed = useMemo(() => {
    const depth = wide ? Math.max(236, Math.min(330, window.innerHeight - AROUND)) : 230;
    return {
      left: 0,
      top: 8,
      day: (width - (wide ? MARGIN : 0)) / Math.max(1, columns.length),
      thread: Math.max(2.2, Math.min(9, depth / Math.max(1, threads.length))),
      gap: wide ? 18 : 13,
    };
  }, [width, wide, columns.length, threads.length]);
  const depth = bedDepth(bed, threads.length, lanes.length);
  const stream = useMemo(() => layOut(threads, lanes, now), [threads, lanes, now]);
  const edge = useMemo(() => {
    const turned = threads.some((t) => t.moves.some((m) => m.column === now));
    return Math.max(bed.left + (Math.max(0, now) + (now < 0 ? 0.3 : progress)) * bed.day, turned ? crossing(bed, now).to + 2 : 0);
  }, [bed, now, progress, threads]);
  const ragged = now < columns.length - 1 ? 9 : 0;
  const drawing = useMemo(() => drawStream(stream, bed, edge, ragged), [stream, bed, edge, ragged]);
  const followed = following ? threads.findIndex((t) => t.id === following) : -1;
  const alone = useMemo(() => (followed >= 0 ? drawThread(stream, bed, followed, edge, ragged) : null), [stream, bed, followed, edge, ragged]);

  const size = wide ? 28 : 24;
  const faces = useMemo(() => {
    const times = new Map<string, number>();
    for (const t of drawing.turns) times.set(t.id, (times.get(t.id) ?? 0) + 1);
    const seated = drawing.turns.filter((t) => (following ? t.id === following : person(t.id)?.voice));
    // On a phone only the restless fit; somebody who crossed twice outranks somebody who crossed once.
    const weigh = (t: Crossing) => (t.from !== undecidedId && t.to !== undecidedId ? 8 : 0) + (times.get(t.id) ?? 0);
    return placeFaces(seated, { size: size + 2, width: edge, depth, weigh, most: wide ? 40 : 10 })
      .sort((a, b) => a.turn.column - b.turn.column || a.y - b.y);
  }, [drawing.turns, person, undecidedId, size, edge, depth, wide, following]);
  const roving = useRoving(faces.length);

  const step = Math.min((reading ?? now) + 1, stream.steps - 1);
  const labels = useMemo(() => {
    const at = lanes.map((id, l) => ({ id, n: stream.counts[step][l], y: currentMiddle(stream, bed, step, l) }));
    // A current of one is thinner than its own name.
    for (let i = 1; i < at.length; i++) at[i].y = Math.max(at[i].y, at[i - 1].y + 18);
    return at;
  }, [lanes, stream, bed, step]);
  /** How far the drawing reaches at this height: a face on the last crossing
   *  stands out past the threads. */
  const endAt = (y: number) => faces.reduce((x, f) => (Math.abs(f.y - y) < size / 2 + 9 ? Math.max(x, f.x + size / 2) : x), edge);
  const readingAt = reading === null ? null : bed.left + (reading + 1) * bed.day;
  // Paper past the pen, clear of the names the currents carry with them.
  const after = edge + (wide ? 128 : 12);
  const blank = width - (wide ? MARGIN : 0) - after;
  const everyone = counted && <p className={wide ? "lg-river-everyone lg-river-everyone--margin" : "lg-river-everyone"} style={wide ? { top: Math.min(0, labels[0].y - 54), width: MARGIN - 12 } : undefined}>{`How all ${threads.length} lean, voted\u00a0or\u00a0not`}</p>;
  const tally = (column: number) => lanes.map((id, l) => `${optionLabel(id)} ${stream.counts[column + 1]?.[l] ?? 0}`).join(", ");

  return (
    <figure className="lg-river-figure" aria-label="How every resident leaned, day by day">
      <p className="lg-river-key">
        Each thread is one of {count(threads.length)} residents. Where one crosses, somebody changed their mind.{onDay && ` Drag sideways to go to another ${columns[0]?.day === null ? "hour" : "day"}.`}
      </p>
      {!wide && everyone}
      {!wide && <Tally labels={labels} />}
      <div className="lg-river" ref={plot} style={{ height: depth }}>
        <svg className="lg-river-water" width={width} height={depth} aria-hidden="true">
          <Weave drawing={drawing} alone={alone} thread={bed.thread * 0.68} />
          {!alone && drawing.turns.map((t) => !person(t.id)?.voice && (
            <circle key={`${t.id}-${t.column}`} className={t.to === undecidedId ? "lg-river-knot lg-river-knot--undecided" : "lg-river-knot"} cx={t.x} cy={t.y} r={3.4} stroke={t.to === undecidedId ? undefined : optionColor(t.to)} />
          ))}
          {faces.map((f) => f.moved && <line key={`${f.turn.id}-${f.turn.column}`} className="lg-river-tie" x1={f.turn.x} y1={f.turn.y} x2={f.x} y2={f.y} />)}
          {readingAt !== null && <line className="lg-river-reading" x1={readingAt} x2={readingAt} y1={0} y2={depth + 6} />}
        </svg>
        {blank > 122 && <Blank left={after} width={blank} begun={now >= 0} over={over} onEnd={onDay && (() => onDay(columns.length - 1))} />}
        <Surface bed={bed} columns={columns} now={now} reading={reading} setReading={setReading} onDay={onDay} tally={tally} />
        <div role="group" aria-label="Turning points" className={reading === null ? undefined : "is-reading"}>
          {faces.map(({ turn, x, y }, i) => (
            <button
              key={`${turn.id}-${turn.column}`}
              type="button"
              {...roving(i)}
              className={turn.column === reading ? "lg-river-face is-today" : "lg-river-face"}
              style={{ left: x, top: y }}
              aria-pressed={following === turn.id}
              aria-label={`${person(turn.id)?.name ?? turn.id}, ${columnName(columns[turn.column])}: ${optionLabel(turn.from)} to ${optionLabel(turn.to)}`}
              onClick={() => follow(following === turn.id ? null : turn.id)}
              onPointerEnter={() => setReading(turn.column)}
              onPointerLeave={() => setReading(null)}
            >
              <Face id={turn.id} size={size} stance={turn.to} />
            </button>
          ))}
        </div>
        {wide && readingAt === null && everyone}
        {wide && labels.map((l) => (
          <span key={l.id} className={`lg-river-label${readingAt !== null ? " lg-river-label--reading" : ""}`} data-stance-id={l.id} data-stance-count={l.n} style={{ top: l.y, left: (readingAt ?? endAt(l.y)) + 12 }}>
            <b className="num">{l.n}</b> {optionLabel(l.id)}
          </span>
        ))}
        <Days columns={columns} bed={bed} now={now} at={reading ?? now} wide={wide} changes={changes} />
      </div>
      <RiverCaption changes={changes} columns={columns} headlines={headlines} reading={reading} over={over} />
      <Table lanes={lanes} counts={stream.counts} columns={columns} now={now} />
    </figure>
  );
}

/** The river as figures, for whoever cannot see it. */
const Table = memo(function Table({ lanes, counts, columns, now }: { lanes: string[]; counts: number[][]; columns: Column[]; now: number }) {
  const { optionLabel } = useScenario();
  return (
    <div className="sr-only">
      <table>
        <caption>Residents for each answer at the end of each day</caption>
        <thead><tr><th scope="col">Day</th>{lanes.map((id) => <th key={id} scope="col">{optionLabel(id)}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Before the first morning</th>{lanes.map((id, l) => <td key={id}>{counts[0][l]}</td>)}</tr>
          {columns.slice(0, now + 1).map((c) => <tr key={c.index}><th scope="row">{columnName(c)}</th>{lanes.map((id, l) => <td key={id}>{counts[c.index + 1]?.[l]}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
});

/** On a phone there is no margin for the names, so they stand above. */
function Tally({ labels }: { labels: Array<{ id: string; n: number }> }) {
  const { optionColor, optionLabel, undecidedId } = useScenario();
  return (
    <ul className="lg-river-tally">
      {labels.map((l) => (
        <li key={l.id} data-stance-id={l.id} data-stance-count={l.n}>
          <span className={l.id === undecidedId ? "stance stance--undecided" : "stance stance--sure"} style={{ "--stance": optionColor(l.id) } as React.CSSProperties}><b className="num">{l.n}</b> {optionLabel(l.id)}</span>
        </li>
      ))}
    </ul>
  );
}

/** What has not happened yet is blank paper, and says so. */
function Blank({ left, width, begun, over, onEnd }: { left: number; width: number; begun: boolean; over: boolean; onEnd?: () => void }) {
  return (
    <div className="lg-river-blank" style={{ left, width }}>
      <p>{!begun ? "Nothing has happened yet." : onEnd ? "The rest of the page is still blank." : over ? "It was stopped here." : "The rest has not happened yet."}</p>
      {onEnd && <button type="button" className="btn" onClick={onEnd}>Read it from the end</button>}
    </div>
  );
}

function Days({ columns, bed, now, at, wide, changes }: { columns: Column[]; bed: Bed; now: number; at: number; wide: boolean; changes: MindChange[] }) {
  const named = useMemo(() => {
    // The day of the vote, then whichever named days have room.
    const perDay = new Map<number | null, number>();
    for (const c of changes) perDay.set(c.day, (perDay.get(c.day) ?? 0) + 1);
    const wanted = columns.filter((c) => c.label).sort((a, b) => Number(b.votes) - Number(a.votes) || (perDay.get(b.day) ?? 0) - (perDay.get(a.day) ?? 0));
    const set: Array<{ column: Column; label: string; middle: number; half: number }> = [];
    for (const column of wanted) {
      const label = capital(inSentence(column.label as string));
      const half = label.length * 3.2 + 10;
      const under = Math.min(bed.left + (column.index + 0.5) * bed.day, bed.left + columns.length * bed.day - half + 10);
      // The first may lean on the edge of the page, and not over it.
      const middle = Math.max(under, bed.left + half - 10);
      if (middle - under > 20 || set.some((s) => Math.abs(s.middle - middle) < s.half + half)) continue;
      set.push({ column, label, middle, half });
      if (set.length === (wide ? 6 : 1)) break;
    }
    return set;
  }, [columns, bed, changes, wide]);
  const every = bed.day >= 20 ? 1 : 5;
  // The day the page is at has its number in a disc, which needs the room.
  const beside = (c: Column) => c.index !== at && Math.abs(c.index - at) * bed.day < 20;
  return (
    <div className="lg-river-days" aria-hidden="true">
      <ol>
        {columns.map((c) => (
          <li key={c.index} className={c.index === at ? "is-now" : c.index > now ? "is-blank" : undefined} style={{ left: bed.left + (c.index + 0.5) * bed.day }}>
            {(c.index === at || c.ordinal % every === 0 || c.ordinal === 1) && !beside(c) ? (c.day !== null ? c.ordinal : columnTick(c)) : ""}
          </li>
        ))}
      </ol>
      {named.map((n) => <span key={n.column.index} className={`lg-river-named${n.column.index > now ? " is-blank" : ""}`} style={{ left: n.middle }}>{n.label}</span>)}
    </div>
  );
}

/** The water itself: read it by hovering, move the page by dragging. */
function Surface({ bed, columns, now, reading, setReading, onDay, tally }: {
  bed: Bed; columns: Column[]; now: number; reading: number | null;
  setReading: (column: number | null) => void; onDay?: (column: number) => void; tally: (column: number) => string;
}) {
  const dragging = useRef(false);
  /** The day asked for last, until the page has turned to it. */
  const wanted = useRef<number | null>(null);
  const frame = useRef(0);
  useEffect(() => { wanted.current = null; }, [now]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const columnUnder = useCallback((e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(columns.length - 1, Math.floor((e.clientX - box.left - bed.left) / bed.day)));
  }, [bed, columns.length]);
  // A finger moves faster than a page can turn: one day per frame.
  const go = (column: number, even?: "again") => {
    if (!onDay || (!even && column === (wanted.current ?? now))) return;
    wanted.current = column;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => onDay(column));
  };
  const last = onDay ? columns.length - 1 : Math.max(0, now);
  const at = Math.max(0, Math.min(last, reading ?? now));
  return (
    <div
      className={onDay ? "lg-river-surface lg-river-surface--live" : "lg-river-surface"}
      role="slider"
      tabIndex={0}
      aria-label={onDay ? "Day this page shows" : "Day to read about"}
      aria-valuemin={1}
      aria-valuemax={last + 1}
      aria-valuenow={at + 1}
      aria-valuetext={columns[at] ? `${columnName(columns[at])}: ${tally(at)}` : undefined}
      onPointerDown={(e) => {
        if (!onDay) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        setReading(null);
        go(columnUnder(e), "again");
      }}
      onPointerMove={(e) => {
        const column = columnUnder(e);
        if (dragging.current) go(column);
        else if (e.pointerType === "mouse") setReading(column <= now ? column : null);
      }}
      onPointerUp={() => { dragging.current = false; }}
      onPointerCancel={() => { dragging.current = false; }}
      onPointerLeave={() => setReading(null)}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 }[e.key];
        // Held down, a key asks for the next day before this one is drawn.
        const from = wanted.current ?? at;
        const to = e.key === "Home" ? 0 : e.key === "End" ? last : by === undefined ? null : Math.max(0, Math.min(last, from + by));
        if (to === null) return;
        e.preventDefault();
        e.stopPropagation();
        if (onDay) go(to, "again");
        else setReading(to);
      }}
      onBlur={() => setReading(null)}
    />
  );
}

export default memo(River);
