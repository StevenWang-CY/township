/**
 * ResultsOverlay — the last edition.
 *
 * Who won, said once and large. Then every town, in a line each, and the
 * people who ended somewhere other than where they began. How this one town
 * voted, face by face, is on the page beside it. It lies over the town at
 * night and goes away with a word.
 */
import { Fragment, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { useLayerStack } from "../hooks/useLayerStack";
import { useScenario } from "../hooks/useScenario";
import type { RunResults, SwingResident } from "../lib/election";
import { typeset } from "../lib/story/cut";
import { displayNames } from "../lib/story/names";
import { Count, count, list } from "../lib/story/words";
import type { AgentState } from "../types/messages";
import BallotBar from "./charts/BallotBar";
import Icon from "./Icon";
import { Face, Stance } from "./town/bits";

interface ResultsOverlayProps {
  results: RunResults;
  townId: string;
  /** This town's residents, for what they are called. */
  people?: AgentState[];
  onDismiss: () => void;
}

const NOBODY: AgentState[] = [];

/** "Forty-six votes for Mejia, 17 for Hathaway and one for Bond. The other 20 did not vote." */
function score(counts: Record<string, number>, undecidedId: string, absent: number, voted: boolean, labelOf: (id: string) => string): string {
  const sides = Object.entries(counts).filter(([id, n]) => id !== undecidedId && n > 0).sort(([, a], [, b]) => b - a);
  if (sides.length === 0) return voted ? "Nobody voted." : "Nobody had decided.";
  const said = `${list(sides.map(([id, n], i) => `${i > 0 ? count(n) : `${Count(n)} ${voted ? "vote" : "resident"}${n === 1 ? "" : "s"}`} for ${labelOf(id)}`))}.`;
  if (absent === 0) return said;
  return `${said} The other ${absent === 1 ? "one" : count(absent)} ${voted ? "did not vote" : "never decided"}.`;
}

export default function ResultsOverlay({ results, townId, people = NOBODY, onDismiss }: ResultsOverlayProps) {
  const scen = useScenario();
  const close = useRef<HTMLButtonElement>(null);
  useLayerStack(true, onDismiss);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus(); };
  }, []);

  const { winner, district, towns, swing, source } = results;
  const here = scen.townMeta(townId);
  // "Analilia Mejia", in full; and "Roads & Bridge", not the plan's own title,
  // which nobody in town has been heard to use.
  const inFull = (id: string) => { const [name, label] = [scen.optionName(id), scen.optionLabel(id)]; return name.includes(label) ? name : label; };
  const voted = source === "election";
  const tally = score(district.counts, scen.undecidedId, (voted ? district.abstained : district.undecided) ?? 0, voted, scen.optionLabel);
  const called = useMemo(() => displayNames([
    ...people, ...swing.filter((s) => !people.some((a) => a.id === s.agentId)).map((s) => ({ id: s.agentId, name: s.name, town: s.town })),
  ]), [people, swing]);
  const nameOf = (a: { id: string; name: string }) => typeset(called[a.id]?.full ?? a.name);
  // This town's own first, then the rest of the district.
  const moved: SwingResident[] = useMemo(() => [...swing].sort((a, b) => Number(b.town === townId) - Number(a.town === townId)).slice(0, 6), [swing, townId]);

  return (
    <div className="results-overlay" role="dialog" aria-modal="false" aria-labelledby="results-title">
      <article className="results-card">
        <button ref={close} type="button" className="btn btn--quiet btn--icon results-close" onClick={onDismiss} aria-label={`Back to ${here.short}`}><Icon name="close" /></button>
        <header>
          <p className="results-kicker">{winner ? `In this simulation, ${towns.length > 1 ? `the ${count(towns.length)} towns` : here.short} chose` : "In this simulation"}</p>
          <h2 id="results-title" className="results-headline">{winner ? inFull(winner) : `No ${scen.optionNoun(false)} came out ahead`}</h2>
          {/* A sentence to a line, where they do not both fit on one. */}
          <p className="results-sub">{tally.split(/(?<=\.) /).map((said, i) => <Fragment key={said}>{i > 0 && " "}<span>{said}</span></Fragment>)}</p>
        </header>

        {towns.length <= 1 && <BallotBar counts={district.counts} />}
        {towns.length > 1 && (
          <section>
            <h3 className="title title--sm">Town by town</h3>
            <ul className="results-towns" aria-label="Results by town">
              {towns.map((t) => (
                <li key={t.town} aria-current={t.town === townId ? "true" : undefined}>
                  <span className="results-town-name">{scen.townMeta(t.town).short}</span>
                  <BallotBar counts={t.counts} compact />
                  <span className="where num">{t.winner ? `${scen.optionLabel(t.winner)} by ${t.margin}` : "A tie"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {moved.length > 0 && (
          <section>
            <h3 className="title title--sm">Who ended up somewhere else</h3>
            <ul className="results-moved">
              {moved.map((s) => (
                <li key={s.agentId}>
                  <Face id={s.agentId} option={s.to} size={30} />
                  <span>
                    <strong>{nameOf({ id: s.agentId, name: s.name })}</strong>{s.town !== townId && <span className="where"> {scen.townMeta(s.town).short}</span>}
                    <span className="change"><Stance id={s.from} /><Icon name="arrow-right" size={11} title="to" /><Stance id={s.to} /></span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer>
          <button type="button" className="btn btn--primary" onClick={onDismiss}>Back to {here.short}</button>
          <Link className="btn btn--quiet" to="/dashboard">Open the Ledger</Link>
          <p className="where">Every one of these voters is an AI character. This says nothing about how anyone real voted, or would.</p>
        </footer>
      </article>
    </div>
  );
}
