/**
 * Towns — the same river, at its sources.
 *
 * One small stream per town on one calendar, every thread the same width in
 * each, so a bend in Dover can be read against the same day in Randolph.
 */
import { memo, useMemo } from "react";
import { Link } from "react-router-dom";
import { useScenario } from "../../hooks/useScenario";
import type { MindChange } from "../../lib/selectors";
import { Count, times } from "./model/counting";
import { ACROSS, inOne, settled } from "./model/lines";
import { bedDepth, drawStream, drawThread, layOut, type Bed, type Thread } from "./model/stream";
import { columnTick, type Column } from "./model/timeline";
import { Answer, Face } from "./people";
import { usePeople } from "./usePeople";
import { useWidth } from "./useWidth";
import Weave from "./Weave";

interface TownsProps {
  threads: Thread[];
  lanes: string[];
  columns: Column[];
  now: number;
  /** The ballots are in, and are not what is counted here. */
  counted: boolean;
  changes: MindChange[];
}

function Towns({ threads, lanes, columns, now, counted, changes }: TownsProps) {
  const { scenario } = useScenario();
  const { person } = usePeople();
  const byTown = useMemo(() => scenario.towns.map((t) => ({ town: t.id, threads: threads.filter((x) => person(x.id)?.town === t.id) })).filter((t) => t.threads.length > 0), [scenario.towns, threads, person]);
  if (byTown.length < 2) return null;
  return (
    <section className="ledger-section ledger-column" aria-labelledby="towns-title">
      <header className="lg-section-head">
        <h2 id="towns-title" tabIndex={-1} className="title">Town by town</h2>
        <p className="lg-section-lede">{settled(`The same days, one town to a line. A thread is one resident here too, so a wide current is a large town, not a loud one.${counted ? " The figures are how everyone leans, voted or not." : ""}`, ACROSS)}</p>
      </header>
      <ul className="lg-towns">
        {byTown.map((t) => <Town key={t.town} town={t.town} threads={t.threads} lanes={lanes} columns={columns} now={now} changes={changes.filter((c) => c.town === t.town)} />)}
      </ul>
      <div className="lg-towns-days" aria-hidden="true">
        <ol>
          {columns.filter((c) => c.ordinal === 1 || c.ordinal % 5 === 0 || c.index === columns.length - 1).map((c) => (
            // The first stands at the bank, not over the edge of the page.
            <li key={c.index} className={c.ordinal === 1 ? "is-first" : undefined} style={c.ordinal === 1 ? undefined : { left: `${((c.index + 0.5) / columns.length) * 100}%` }}>{c.day !== null ? (c.ordinal === 1 ? "Day 1" : c.ordinal) : columnTick(c)}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const Town = memo(function Town({ town, threads, lanes, columns, now, changes }: { town: string; threads: Thread[]; lanes: string[]; columns: Column[]; now: number; changes: MindChange[] }) {
  const { townMeta, optionLabel, optionIds, undecidedId } = useScenario();
  const { person, following } = usePeople();
  const [box, width] = useWidth<HTMLDivElement>(780);
  const bed: Bed = useMemo(() => ({ left: 0, top: 3, day: width / Math.max(1, columns.length), thread: 3.2, gap: 7 }), [width, columns.length]);
  const stream = useMemo(() => layOut(threads, lanes, now), [threads, lanes, now]);
  const edge = Math.max(0.4, now + 1) * bed.day;
  const ragged = now < columns.length - 1 ? 5 : 0;
  const drawing = useMemo(() => drawStream(stream, bed, edge, ragged), [stream, bed, edge, ragged]);
  const depth = bedDepth(bed, threads.length, lanes.length);
  const mine = following ? threads.findIndex((t) => t.id === following) : -1;
  const alone = mine >= 0 ? drawThread(stream, bed, mine, edge, ragged) : null;
  const counts = stream.counts[stream.steps - 1];
  const restless = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of changes) n.set(c.agentId, (n.get(c.agentId) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || Number(person(b[0])?.voice) - Number(person(a[0])?.voice))[0];
  }, [changes, person]);
  const who = restless && person(restless[0]);

  return (
    <li className="lg-town">
      <div className="lg-town-words">
        <h3><Link to={`/town/${town}`}>{townMeta(town).short}</Link></h3>
        <p className="where">{threads.length} residents</p>
        {who && (
          <p className="lg-town-restless">
            <Face id={who.id} size={26} />
            <span>{restless[1] > 1 ? `${inOne(who.name)} changed their mind ${times(restless[1])}.` : changes.length === 1 ? `${inOne(who.name)} changed their mind.` : `${Count(changes.length)} people changed their minds, ${inOne(who.name)} among them.`}</span>
          </p>
        )}
        {!who && <p className="lg-town-restless">Nobody has changed their mind.</p>}
      </div>
      <div className="lg-town-river" ref={box}>
        <svg width={width} height={depth} role="img" aria-label={`${townMeta(town).short}: ${lanes.map((id, l) => `${counts[l]} ${id === undecidedId ? "undecided" : `for ${optionLabel(id)}`}`).join(", ")}. ${changes.length} ${changes.length === 1 ? "change" : "changes"} of mind.`}>
          <Weave drawing={drawing} alone={alone} thread={2.2} />
        </svg>
      </div>
      <ul className="lg-town-counts num">
        {[...optionIds, undecidedId].map((id) => {
          const n = counts[lanes.indexOf(id)];
          return n > 0 && <li key={id}><b>{n}</b> <Answer id={id} /></li>;
        })}
      </ul>
    </li>
  );
});

export default memo(Towns);
