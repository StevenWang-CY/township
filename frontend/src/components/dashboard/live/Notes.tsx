/** Notes — what a live ledger says about the run itself: where to watch it, how
 *  to see it again, and what there is to say before there has been one. */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useScenario } from "../../../hooks/useScenario";
import { useRoster } from "../../town/useRoster";
import { Count } from "../model/counting";
import { ACROSS, settled } from "../model/lines";
import { PeopleProvider } from "../people";
import { usePeople } from "../usePeople";
import { Row } from "../Votes";
import type { FinishedRun } from "./useFinishedRun";

/** While a run is on there is one thing to do here: go and watch it. */
export function WatchLive() {
  const { scenario, townMeta } = useScenario();
  const first = scenario.towns[0]?.id;
  return first ? <Link className="link" to={`/town/${first}`}>Watch it in {townMeta(first).short}</Link> : null;
}

/** Plays a finished run again, or without one the recording the package came
 *  with, and goes to the first town to see it. */
function useReplay(): { play: (runId?: string) => Promise<void>; trouble: string | null } {
  const { scenario } = useScenario();
  const navigate = useNavigate();
  const [trouble, setTrouble] = useState<string | null>(null);
  const play = async (runId?: string) => {
    setTrouble(null);
    try {
      const res = await fetch("/api/simulation/replay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(runId ? { run_id: runId } : {}) });
      if (!res.ok) throw new Error(String(res.status));
      navigate(`/town/${scenario.towns[0]?.id ?? ""}`);
    } catch {
      setTrouble("That recording could not be opened. If the town is busy, try again when it is done.");
    }
  };
  return { play, trouble };
}

export function AboutRun({ run }: { run: FinishedRun }) {
  const { play, trouble } = useReplay();
  return (
    <>
      <button type="button" className="link" onClick={() => void play(run.id)}>Watch it again</button>
      <a className="link" href={`/api/runs/${encodeURIComponent(run.id)}/export`} download>Download the record</a>
      {trouble && <span className="ledger-trouble" role="alert">{trouble}</span>}
    </>
  );
}

export function NothingYet({ looking }: { looking: boolean }) {
  const { play, trouble } = useReplay();
  if (looking) return <p role="status">Opening the last run…</p>;
  return (
    <>
      <p>{settled("Nobody has said where they stand yet. Start the day or plan a campaign below, and this page fills in as it goes: who stands where, who changed their mind, and who said the thing that did it.", ACROSS)}</p>
      <p><button type="button" className="link" onClick={() => void play()}>Watch the recording it came with</button></p>
      {trouble && <p className="ledger-trouble" role="alert">{trouble}</p>}
    </>
  );
}

/** Before there is an answer there are the people who will be asked. */
export function Everybody() {
  const roster = useRoster();
  const byId = useMemo(() => Object.fromEntries(roster.map((a) => [a.id, a])), [roster]);
  return roster.length > 0 ? <PeopleProvider roster={byId}><ByTown /></PeopleProvider> : null;
}

function ByTown() {
  const { scenario, townMeta, undecidedId } = useScenario();
  const { all, person } = usePeople();
  return (
    <section className="ledger-section ledger-column" aria-labelledby="everybody-title">
      <header className="lg-section-head"><h2 id="everybody-title" className="title">{Count(all.length)} people to ask</h2></header>
      <dl className="lg-votes">
        {scenario.towns.map(({ id }) => {
          const here = all.filter((p) => p.town === id);
          return here.length > 0 && (
            <div key={id} className="lg-votes-row">
              <dt><b className="num">{here.length}</b> in {townMeta(id).short}</dt>
              <dd><Row people={here.map((p) => p.id)} stance={undecidedId} following={null} names={(who) => person(who)?.name ?? who} /></dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
