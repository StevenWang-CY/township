/**
 * Votes — who voted, one face each.
 *
 * Rows of faces are the bar chart: every resident is the same width, so the
 * longer line is the larger count. The ones who stayed home get a line too.
 * Town by town there is a small table, because that is what figures are for.
 */
import { memo, useMemo } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import type { MindChange } from "../../lib/selectors";
import { list } from "../../lib/story/words";
import { Miscounted } from "../town/Votes";
import { count, Count, times } from "./model/counting";
import { ACROSS, held, inOne, settled } from "./model/lines";
import { columnName, type Column } from "./model/timeline";
import { Answer, Face, Who } from "./people";
import { usePeople } from "./usePeople";

interface VotesProps {
  ballots: WsState["ballots"];
  changes: MindChange[];
  columns: Column[];
  now: number;
  /** Nothing more is coming. */
  over: boolean;
}

function Votes({ ballots, changes, columns, now, over }: VotesProps) {
  const { optionIds } = useScenario();
  const { all, person, following } = usePeople();
  const who = person(following);
  const own = who?.votes ? ballots[who.id] : undefined;
  const rows = useMemo(() => {
    const cast = (option: string | null) => all.filter((p) => p.votes && ballots[p.id] && ballots[p.id].option === option);
    return { voted: optionIds.map((id) => ({ id, people: cast(id) })).filter((r) => r.people.length > 0), home: cast(null), barred: all.filter((p) => !p.votes) };
  }, [all, ballots, optionIds]);
  const votingDay = columns.find((c) => c.votes);
  const n = rows.voted.reduce((sum, r) => sum + r.people.length, 0);
  const inSoFar = n + rows.home.length;
  const voters = all.length - rows.barred.length;

  if (!votingDay) return null;
  return (
    <section className="ledger-section ledger-column" aria-labelledby="votes-title">
      <header className="lg-section-head">
        <h2 id="votes-title" tabIndex={-1} className="title">Who voted</h2>
        <p className="lg-section-lede">
          {inSoFar === 0 ? <Waiting columns={columns} votingDay={votingDay} now={now} over={over} /> : (
            <>
              {who && own ? <>{inOne(who.name)} {own.option ? <>voted for <Answer id={own.option} /></> : "did not vote"}. </> : <Restless home={rows.home.map((p) => p.id)} changes={changes} />}
              {settled(`${n === 0 ? "None" : Count(n)} of the ${count(voters)} residents ${rows.barred.length > 0 ? "who can vote " : ""}${inSoFar < voters ? "have voted so far" : rows.barred.length > 0 ? "did" : "voted"}.`, ACROSS)}
            </>
          )}
        </p>
      </header>
      {inSoFar > 0 && (
        <dl className="lg-votes">
          {rows.voted.map((r) => (
            <div key={r.id} className="lg-votes-row">
              <dt><b className="num">{r.people.length}</b> <Answer id={r.id} /></dt>
              <dd><Row people={r.people.map((p) => p.id)} stance={r.id} following={following} names={(id) => person(id)?.name ?? id} /></dd>
            </div>
          ))}
          {([["did not vote", rows.home], ["could not vote", rows.barred]] as const).map(([what, people]) => people.length > 0 && (
            <div key={what} className="lg-votes-row lg-votes-row--home">
              <dt><b className="num">{people.length}</b> {what}</dt>
              <dd><Row people={people.map((p) => p.id)} following={following} names={(id) => person(id)?.name ?? id} /></dd>
            </div>
          ))}
        </dl>
      )}
      {inSoFar > 0 && <ByTown ballots={ballots} options={rows.voted.map((r) => r.id)} />}
      {inSoFar > 0 && <Miscounted among={all} ballots={ballots} nameOf={(id) => person(id)?.name ?? id} />}
    </section>
  );
}

function ByTown({ ballots, options }: { ballots: WsState["ballots"]; options: string[] }) {
  const { scenario, townMeta } = useScenario();
  const { all } = usePeople();
  const towns = scenario.towns.map(({ id }) => {
    const voters = all.filter((p) => p.votes && p.town === id && ballots[p.id]);
    return { id, voters, chose: (option: string | null) => voters.filter((p) => ballots[p.id].option === option).length };
  }).filter((t) => t.voters.length > 0);
  if (towns.length < 2) return null;
  return (
    <table className="lg-figures">
      <caption className="sr-only">The same votes, town by town</caption>
      <thead>
        <tr><td />{options.map((id) => <th key={id} scope="col"><Answer id={id} /></th>)}<th scope="col">Did not vote</th></tr>
      </thead>
      <tbody>
        {towns.map((t) => (
          <tr key={t.id}>
            <th scope="row">{townMeta(t.id).short}</th>
            {[...options, null].map((id) => <td key={id ?? ""} className="num">{t.chose(id)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A line of people, one face each. */
export function Row({ people, stance, following, names }: { people: string[]; stance?: string; following: string | null; names: (id: string) => string }) {
  return (
    <>
      <span className="sr-only">{list(people.map(names))}</span>
      <span className="lg-votes-faces" aria-hidden="true">
        {people.map((id) => <span key={id} title={names(id)} className={following && following !== id ? "is-dim" : undefined}><Face id={id} size={26} stance={stance} /></span>)}
      </span>
    </>
  );
}

function Waiting({ columns, votingDay, now, over }: Pick<VotesProps, "columns" | "now" | "over"> & { votingDay: Column }) {
  const left = votingDay.index - Math.max(0, now);
  if (over) return <>Nobody voted.{votingDay.day !== null && ` The day for it was to be ${held(columnName(votingDay))}.`}</>;
  if (votingDay.day === null) return <>The vote is at the end of the day.</>;
  return <>Nobody has voted yet. The day for it is {held(columnName(columns[votingDay.index]))}{left > 1 ? `, ${count(left)} days away` : left === 1 ? ", tomorrow" : left === 0 ? ", today" : ""}.</>;
}

/** Somebody who worked hardest at deciding and then was not counted. */
function Restless({ home, changes }: { home: string[]; changes: MindChange[] }) {
  const { person } = usePeople();
  const tries = new Map<string, number>();
  for (const c of changes) tries.set(c.agentId, (tries.get(c.agentId) ?? 0) + 1);
  const n = (id: string) => tries.get(id) ?? 0;
  const [most] = home.filter((id) => n(id) > 1).sort((a, b) => n(b) - n(a) || Number(person(b)?.voice) - Number(person(a)?.voice));
  return most ? <><Who id={most} /> changed their mind {times(n(most))}, and did not vote. </> : null;
}

export default memo(Votes);
