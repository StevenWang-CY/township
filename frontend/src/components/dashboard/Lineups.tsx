/**
 * Lineups — who moved whom.
 *
 * Each town's people stand in a line, the way a paper prints a team, and a
 * thread runs over their heads from whoever said something to whoever it
 * moved, in the colour of the answer they went to. Only the people the record
 * connects are here; follow one of them to see their threads alone.
 */
import { memo, useMemo, useState } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { MindChange } from "../../lib/selectors";
import { count, Count, list } from "../../lib/story/words";
import { lineupsOf, overhead, tiesOf, type Lineup, type Tie } from "./model/lineup";
import { ACROSS, inOne, settled } from "./model/lines";
import { columnOf, columnShort, type Column } from "./model/timeline";
import { Answer, figureSize, Standee, Who } from "./people";
import { usePeople } from "./usePeople";
import { useRoving } from "./useRoving";
import { useWidth } from "./useWidth";
import { quoted } from "../../lib/story/cut";

interface LineupsProps { changes: MindChange[]; columns: Column[]; stances: Record<string, string> }

function Lineups({ changes, columns, stances }: LineupsProps) {
  const { scenario } = useScenario();
  const { person, following } = usePeople();
  const ties = useMemo(() => tiesOf(changes), [changes]);
  const shown = useMemo(() => ties.filter((t) => (following ? t.from === following || t.to === following : t.main)), [ties, following]);
  const lineups = useMemo(() => lineupsOf(shown, scenario.towns.map((t) => t.id)), [shown, scenario.towns]);
  const movers = useMemo(() => {
    const minds = new Map<string, Set<string>>();
    for (const t of ties) if (t.main) minds.set(t.from, (minds.get(t.from) ?? new Set()).add(t.to));
    return [...minds].map(([id, moved]) => ({ id, n: moved.size })).sort((a, b) => b.n - a.n || Number(person(b.id)?.voice) - Number(person(a.id)?.voice));
  }, [ties, person]);
  if (ties.length === 0) return null;
  const followed = person(following);

  return (
    <section className="ledger-section ledger-column" aria-labelledby="threads-title">
      <header className="lg-section-head">
        <h2 id="threads-title" tabIndex={-1} className="title">Who moved whom</h2>
        <p className="lg-section-lede">
          {followed ? (shown.length === 0 ? `The record ties nobody’s change of mind to ${inOne(followed.name)}.` : `Every thread the record ties to ${inOne(followed.name)}.`)
            : <Lede movers={movers} threads={shown.length} />}
        </p>
      </header>
      <div className="lg-lineups">
        {lineups.map((l) => <Line key={l.town} lineup={l} columns={columns} stances={stances} />)}
      </div>
    </section>
  );
}

/** The people who changed the most minds, by name. */
function Lede({ movers, threads }: { movers: Array<{ id: string; n: number }>; threads: number }) {
  const { person } = usePeople();
  const most = movers[0]?.n ?? 0;
  const top = movers.filter((m) => m.n === most);
  const how = settled("Each thread runs from the one who said it to the one it moved.", ACROSS);
  if (most < 2 || top.length > 4) return <>{Count(threads)} {threads === 1 ? "change of mind" : "changes of mind"} came from something somebody said. {how}</>;
  return <>{list(top.map((m) => inOne(person(m.id)?.name ?? m.id)))} {top.length > 1 ? "each changed" : "changed"} {count(most)} minds, more than anyone else. {how}</>;
}

/** Room a name needs, and the least room a person does. */
const NAME = 106;
const PERSON = 34;
/** More people than fit in half the page stand across the whole of it. */
const LONG = 16;
/** From the heels to the first row of names, and from row to row. */
const HEEL = 11;
const ROW = 18;

const Line = memo(function Line({ lineup, columns, stances }: { lineup: Lineup; columns: Column[]; stances: Record<string, string> }) {
  const { townMeta, optionColor, undecidedId } = useScenario();
  const { person, following, follow } = usePeople();
  const [box, width] = useWidth<HTMLDivElement>(580);
  const [pointed, setPointed] = useState<string | null>(null);
  const { people, ties } = lineup;
  const roving = useRoving(people.length);
  // On a phone the line runs past the edge and can be walked along.
  const place = Math.max(PERSON, Math.min(72, width / people.length));
  const long = place * people.length;
  const x = (id: string) => (people.indexOf(id) + 0.5) * place;
  const tiers = Math.min(3, Math.ceil(NAME / place));
  const ground = useMemo(() => {
    const reach = Math.max(0, ...ties.map((t) => Math.abs(people.indexOf(t.from) - people.indexOf(t.to))));
    return Math.min(128, 40 + reach * place * 0.5);
  }, [ties, people, place]);
  const focus = pointed ?? following;
  const body = figureSize().height;
  const spread = useMemo(() => {
    // Threads that end at the same person arrive side by side.
    const ends = new Map<string, Tie[]>();
    for (const t of ties) ends.set(t.to, [...(ends.get(t.to) ?? []), t]);
    return new Map(ties.map((t) => {
      const all = ends.get(t.to) as Tie[];
      return [t, (all.indexOf(t) - (all.length - 1) / 2) * 6];
    }));
  }, [ties]);
  // With nobody pointed at, the thread the record credits most speaks for the town.
  const told = useMemo(() => {
    if (focus) return ties.filter((t) => t.from === focus || t.to === focus);
    const quotable = ties.filter((t) => t.change.causes.some((c) => c.agentId === t.from && !c.argued && c.note));
    return [...quotable].sort((a, b) => b.weight - a.weight).slice(0, 1);
  }, [ties, focus]);

  return (
    <figure className="lg-lineup" data-long={people.length > LONG || undefined}>
      <figcaption><b>{townMeta(lineup.town).short}</b></figcaption>
      <div className="lg-lineup-scroll" ref={box}>
      <div className="lg-lineup-stage" style={{ width: Math.max(long, 1), height: ground + body + HEEL + tiers * ROW + 2 }}>
        <svg width={long} height={ground} aria-hidden="true">
          {ties.map((t) => {
            const to = t.change.to;
            const end = x(t.to) + (spread.get(t) ?? 0);
            const dim = focus && t.from !== focus && t.to !== focus;
            return (
              <g key={`${t.change.id}-${t.from}`} className={dim ? "lg-tie lg-tie--dim" : "lg-tie"} style={{ color: to === undecidedId ? "var(--color-ink-3)" : optionColor(to) }}>
                <path d={overhead(x(t.from), end, ground - 3, 4)} className={to === undecidedId ? "lg-tie-line lg-tie-line--undecided" : "lg-tie-line"} style={{ strokeWidth: to === undecidedId ? 2.2 : 1.4 + t.weight * 1.6 }} />
                <circle cx={end} cy={ground - 3} r={3} fill="currentColor" />
              </g>
            );
          })}
        </svg>
        <div role="group" aria-label={`People in ${townMeta(lineup.town).short} the record connects`}>
          {people.map((id, i) => {
            const p = person(id);
            const tier = i % tiers;
            return (
              <button
                key={id}
                type="button"
                {...roving(i)}
                className={focus && focus !== id && !told.some((t) => t.from === id || t.to === id) ? "lg-lineup-person is-dim" : "lg-lineup-person"}
                style={{ left: x(id), top: ground, width: place, height: body + HEEL + (tier + 1) * ROW }}
                aria-pressed={following === id}
                aria-label={`${p?.name ?? id}. ${describe(id, ties, (who) => person(who)?.name ?? who)}`}
                onClick={() => follow(following === id ? null : id)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(id)}
                onPointerLeave={() => setPointed(null)}
                onFocus={() => setPointed(id)}
                onBlur={() => setPointed(null)}
              >
                <Standee id={id} stance={stances[id] ?? undecidedId} />
                {tier > 0 && <span className="lg-lineup-stem" style={{ top: body + HEEL - 2, height: tier * ROW }} />}
                <span className="lg-lineup-name" style={{ top: body + HEEL + tier * ROW }}>{p?.called}</span>
              </button>
            );
          })}
        </div>
      </div>
      </div>
      <Told ties={pointed ? told.slice(0, 3) : told} columns={columns} />
    </figure>
  );
});

function describe(id: string, ties: readonly Tie[], name: (id: string) => string): string {
  const out = ties.filter((t) => t.from === id).map((t) => name(t.to));
  const into = ties.filter((t) => t.to === id).map((t) => name(t.from));
  return [out.length > 0 && `Moved ${list([...new Set(out)])}`, into.length > 0 && `Moved by ${list([...new Set(into)])}`].filter(Boolean).join(". ");
}

/** The threads of whoever the page is about just now, in words. */
function Told({ ties, columns }: { ties: Tie[]; columns: Column[] }) {
  const { undecidedId } = useScenario();
  return (
    <ul className="lg-lineup-told">
      {ties.map((t) => {
        const cause = t.change.causes.find((k) => k.agentId === t.from);
        return (
          <li key={`${t.change.id}-${t.from}`}>
            <span className="where num">{columnShort(columns[columnOf(columns, t.change)])}</span>{" "}
            <Who id={t.from} /> moved <Who id={t.to} /> {t.change.to === undecidedId ? "to" : "toward"} <Answer id={t.change.to} />
            {cause && !cause.argued && cause.note ? <>. <span className="lg-told-note">{settled(quoted(cause.note))}</span></> : "."}
          </li>
        );
      })}
    </ul>
  );
}

export default memo(Lineups);
