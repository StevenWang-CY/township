/**
 * Diary — how minds changed, one line each.
 *
 * Who, from what to what, because of whom, in the resident's own recorded
 * sentence, with what they cited set in the margin. Written residents get an
 * entry; background neighbors, who keep no diary, get a line at the end of
 * their day.
 */
import { memo, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useEngine } from "../../demo/DemoPlayerContext";
import { useScenario } from "../../hooks/useScenario";
import type { Cause } from "../../lib/attribution";
import type { MindChange } from "../../lib/selectors";
import { quoted, typeset } from "../../lib/story/cut";
import Icon from "../Icon";
import { LeftOutNote } from "../person/SpeechText";
import { remains } from "../person/words";
import { count, Count, times } from "./model/counting";
import { ACROSS, held, inOne, lastWords, settled } from "./model/lines";
import { changeLine, changeNote, quoteFrom } from "./model/prose";
import { columnName, columnOf, columnShort, type Column } from "./model/timeline";
import { Answer, Face, Prose, Who } from "./people";
import { usePeople, type Person } from "./usePeople";
import { tongueOf } from "../../lib/story/words";

type Order = "day" | "person";

/** Entries shown before the page offers the rest. */
const FOLD = 10;

export interface DiaryProps {
  changes: MindChange[];
  columns: Column[];
  /** Nothing more is coming. */
  over: boolean;
}

function Diary({ changes, columns, over }: DiaryProps) {
  const { all, person, following, follow } = usePeople();
  const [order, setOrder] = useState<Order>("day");
  const [unfolded, setUnfolded] = useState(false);
  const shown = useMemo(
    () => (following ? changes.filter((c) => c.agentId === following || c.causes.some((k) => k.agentId === following && k.way !== "against")) : changes),
    [changes, following],
  );
  const who = person(following);
  const movers = new Set(changes.map((c) => c.agentId)).size;
  const cites = changes.some((c) => !c.derived);
  const lines = { columns, fold: unfolded || following ? Infinity : FOLD, onUnfold: () => setUnfolded(true) };

  return (
    <section className="ledger-section ledger-column" aria-labelledby="diary-title">
      <header className="lg-section-head">
        <h2 id="diary-title" tabIndex={-1} className="title">How minds changed</h2>
        <p className="lg-section-lede">
          {who ? <Trail who={who} changes={changes.filter((c) => c.agentId === who.id)} named={shown.filter((c) => c.agentId !== who.id).length} />
            : changes.length === 0 && over ? "Nobody changed their mind."
            : changes.length === 0 ? settled("Nobody has changed their mind yet. When somebody does, it is written here, with the reason the record gives.", ACROSS)
              : <>{Count(movers)} of the {count(all.length)} residents changed their {movers === 1 ? "mind" : "minds"}{changes.length > movers ? `, ${times(changes.length)}${movers === 1 ? "" : " between them"}` : movers > 1 ? ", once each" : ""}. {settled(cites ? "Here is each one as it happened, with the reason the record gives." : "This recording was made before residents gave their reasons, so the margin names whoever they had just heard from.", ACROSS)}</>}
        </p>
        <div className="lg-section-tools">
          {changes.length > 1 && (
            <div className="lg-segments" role="group" aria-label="Order of the diary">
              {(["day", "person"] as const).map((o) => (
                <button key={o} type="button" className="lg-segment" aria-pressed={order === o} onClick={() => setOrder(o)}>{o === "day" ? "By day" : "By person"}</button>
              ))}
            </div>
          )}
          <FollowPicker />
        </div>
      </header>
      {order === "day" ? <ByDay changes={shown} {...lines} /> : <ByPerson changes={shown} {...lines} onFollow={follow} />}
    </section>
  );
}

/** "Tom Kowalski came undecided, leaned to Hathaway on day 1 ..." in one breath. */
function Trail({ who, changes, named }: { who: Person; changes: MindChange[]; named: number }) {
  const has = who.plural ? "have" : "has";
  return (
    <>
      {changes.length === 0 ? `${inOne(who.name)} ${has} not changed their mind.` : (
        <>{inOne(who.name)} went from <Answer id={changes[0].from} />{changes.map((c) => <span key={c.id}> to <Answer id={c.to} /></span>)}.</>
      )}
      {named > 0 && ` ${who.called} ${who.plural ? "are" : "is"} named in ${count(named)} other ${named === 1 ? "change" : "changes"}.`}
    </>
  );
}

function FollowPicker() {
  const { townMeta } = useScenario();
  const { all, following, follow } = usePeople();
  const byTown = useMemo(() => {
    const out = new Map<string, Person[]>();
    for (const p of all) out.set(p.town, [...(out.get(p.town) ?? []), p]);
    return [...out];
  }, [all]);
  return (
    <label className="lg-follow-picker">
      <span>Follow</span>
      <select className="input" value={following ?? ""} onChange={(e) => follow(e.target.value || null)}>
        <option value="">everyone</option>
        {byTown.map(([town, people]) => (
          <optgroup key={town} label={townMeta(town).short}>
            {[...people].sort((a, b) => Number(b.voice) - Number(a.voice) || a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

interface ListProps { changes: MindChange[]; columns: Column[]; fold: number; onUnfold: () => void }

/** As many whole groups as it takes to pass the fold. */
function upToFold<T>(groups: T[], size: (g: T) => number, fold: number): T[] {
  let n = 0;
  const out: T[] = [];
  for (const g of groups) {
    if (n >= fold) break;
    out.push(g);
    n += size(g);
  }
  return out;
}

function Rest({ left, one, many, onUnfold }: { left: number; one: string; many: string; onUnfold: () => void }) {
  if (left <= 0) return null;
  return <p className="lg-diary-rest"><button type="button" className="btn" onClick={onUnfold}>Read {count(left)} more {left === 1 ? one : many}</button></p>;
}

function ByDay({ changes, columns, fold, onUnfold }: ListProps) {
  const { person } = usePeople();
  const days = useMemo(() => {
    const out = new Map<number, MindChange[]>();
    for (const c of changes) {
      const column = columnOf(columns, c);
      out.set(column, [...(out.get(column) ?? []), c]);
    }
    return [...out].sort((a, b) => a[0] - b[0]);
  }, [changes, columns]);
  const open = upToFold(days, ([, list]) => list.filter((x) => person(x.agentId)?.voice).length, fold);
  return (
    <>
    <ol className="lg-diary">
      {open.map(([column, list]) => {
        const c = columns[column];
        const entries = list.filter((x) => person(x.agentId)?.voice);
        const others = list.filter((x) => !person(x.agentId)?.voice);
        return (
          <li key={column} className="lg-diary-day">
            <h3 className="lg-diary-date">
              {c?.day != null ? <><b>Day {c.ordinal}</b> <span>{held(columnName(c))}</span></> : <b>{c ? columnName(c) : "Before the first morning"}</b>}
            </h3>
            <div className="lg-diary-entries">
              {entries.map((x) => <Entry key={x.id} change={x} />)}
              {others.length > 0 && <Also changes={others} alone={entries.length === 0} />}
            </div>
          </li>
        );
      })}
    </ol>
    <Rest left={days.length - open.length} one="day" many="days" onUnfold={onUnfold} />
    </>
  );
}

function ByPerson({ changes, columns, fold, onUnfold, onFollow }: ListProps & { onFollow: (id: string) => void }) {
  const { person } = usePeople();
  const people = useMemo(() => {
    const out = new Map<string, MindChange[]>();
    for (const c of changes) out.set(c.agentId, [...(out.get(c.agentId) ?? []), c]);
    return [...out].sort((a, b) => Number(person(b[0])?.voice) - Number(person(a[0])?.voice) || b[1].length - a[1].length || a[1][0].id - b[1][0].id);
  }, [changes, person]);
  const written = people.filter(([id]) => person(id)?.voice);
  const others = people.filter(([id]) => !person(id)?.voice).flatMap(([, list]) => list);
  const open = upToFold(written, ([, list]) => list.length, fold);
  return (
    <>
    <ol className="lg-diary">
      {open.map(([id, list]) => {
        const p = person(id) as Person;
        return (
          <li key={id} className="lg-diary-day lg-diary-day--person">
            <h3 className="lg-diary-date">
              <button type="button" className="lg-diary-who" onClick={() => onFollow(id)}>
                <Face id={id} size={44} stance={list[list.length - 1].to} />
                <b>{p.name}</b>
              </button>
              <span>{typeset(p.occupation)}</span>
            </h3>
            <div className="lg-diary-entries">
              {list.map((x) => <Entry key={x.id} change={x} when={columnShort(columns[columnOf(columns, x)])} />)}
            </div>
          </li>
        );
      })}
      {others.length > 0 && open.length === written.length && (
        <li className="lg-diary-day">
          <h3 className="lg-diary-date"><b>Neighbors</b></h3>
          <div className="lg-diary-entries"><Also changes={others} alone /></div>
        </li>
      )}
    </ol>
    <Rest left={written.length - open.length} one="person" many="people" onUnfold={onUnfold} />
    </>
  );
}

/** Neighbors run on in one paragraph, as a paper prints the minor notices. */
function Also({ changes, alone }: { changes: MindChange[]; alone: boolean }) {
  const { lex } = usePeople();
  return (
    <p className="lg-diary-also">
      {!alone && "The same evening: "}
      {changes.map((c, i) => <span key={c.id}>{i > 0 && " "}<Prose parts={changeLine(c, lex)} /></span>)}
    </p>
  );
}

const Entry = memo(function Entry({ change, when }: { change: MindChange; when?: string }) {
  const { lex, person } = usePeople();
  const [open, setOpen] = useState(false);
  const quote = quoteFrom(change.said);
  const whole = change.said ? typeset(change.said) : null;
  const more = whole !== null && quote !== null && whole.length > quote.length + 20;
  const words = quote && held(quoted(open && whole ? whole : quote));
  const end = words ? lastWords(words) : 0;
  const who = person(change.agentId);
  return (
    <article className="lg-entry" id={`change-${change.id}`}>
      {when === undefined ? <Face id={change.agentId} size={44} stance={change.to} /> : <span className="lg-entry-when num">{when}</span>}
      <div className="lg-entry-body">
        <p className="lg-entry-line">
          {when === undefined ? <Prose parts={changeLine(change, lex)} link={change.agentId} /> : <Prose parts={changeNote(change, lex)} />}
        </p>
        {quote && words && (
          <blockquote className="lg-entry-quote" lang={tongueOf(quote)}>
            {words.slice(0, end)}
            <span className="lg-end">
              {words.slice(end)}
              {more && <> <button type="button" className="lg-entry-more" aria-expanded={open} aria-label={`${open ? "Less" : "More"} from ${who?.name ?? change.agentId}`} onClick={() => setOpen(!open)}>{open ? "less" : "more"}</button></>}
            </span>
          </blockquote>
        )}
        {open && remains(change.unless) && <p className="lg-entry-unless"><b>What would change it again</b><span>{settled(quoted(change.unless as string))}</span></p>}
        {open && <LeftOutNote texts={[whole, change.unless]} />}
      </div>
      <Notes causes={change.causes} derived={change.derived} called={who?.called ?? ""} most={open ? 6 : 2} />
    </article>
  );
});

/** The margin: what they cited, in their own words, or whom they had just
 *  heard when the recording kept no more than that. */
function Notes({ causes, derived, called, most }: { causes: Cause[]; derived: boolean; called: string; most: number }) {
  // A recording has every headline's page; a live town forgets the early ones.
  const whole = useEngine() !== null;
  // Where all the words of a note were left out, whom they had it from is left.
  const listed = causes.filter((c) => c.headline || remains(c.note) || (c.note && c.agentId));
  if (listed.length === 0) return null;
  return (
    <aside className="lg-entry-notes">
      <p className="lg-notes-head">{called} {derived ? "had just heard from" : "cited"}</p>
      <ul>
        {listed.slice(0, most).map((c, i) => (
          <li key={i} className="lg-note">
            {c.agentId ? <Face id={c.agentId} size={24} /> : <Icon name={c.kind === "news" ? "news" : "calendar"} size={18} className="lg-note-mark" />}
            <div>
              {c.agentId ? <Who id={c.agentId} />
                : c.headline && whole && !derived ? <Link className="lg-note-title is-quoted" to={`/gods-view?news=${encodeURIComponent(c.newsId ?? "")}`} title="How everyone took it">{settled(quoted(c.headline))}</Link>
                : <span className={c.headline ? "lg-note-title is-quoted" : "lg-note-title"}>{c.headline ? settled(quoted(c.headline)) : c.kind === "event" ? "In town" : "Thinking it over"}</span>}
              {!derived && remains(c.note) && !c.argued && c.note !== c.headline && <p>{settled(quoted(c.note))}</p>}
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

export default memo(Diary);
