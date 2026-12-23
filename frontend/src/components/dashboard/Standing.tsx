/** Standing — the question, and where things stand, in one honest sentence. */
import { memo, useMemo, type ReactNode } from "react";
import { useScenario } from "../../hooks/useScenario";
import { plainly } from "../atlas/words";
import { ACROSS, held, settled } from "./model/lines";
import { standingLine, type Standing as Facts } from "./model/prose";
import { Prose } from "./people";

interface StandingProps {
  facts: Facts;
  /** "Day 6 of 22 · Wednesday, April 1", or which run this is once it is over. */
  dateline: string;
  /** What can be done with the run the page is about. */
  actions?: ReactNode;
  /** What is on the page. */
  contents?: ReactNode;
  /** Said under the question while nobody has answered it. */
  unanswered?: ReactNode;
}

function Standing({ facts, dateline, actions, contents, unanswered }: StandingProps) {
  const { question } = useScenario();
  const line = useMemo(() => standingLine(facts), [facts]);
  const asked = settled(plainly(question), ACROSS);
  const answered = facts.total > 0;
  return (
    <header className="ledger-head ledger-column">
      <div className="ledger-dateline">
        <p className="num"><span>{held(dateline)}</span>{actions}</p>
        {contents}
      </div>
      {/* Until there is an answer, the question is what there is to say. */}
      <h1 className={answered ? "ledger-question" : "ledger-standing"}>{asked}</h1>
      {answered
        ? <p className="ledger-standing"><Prose parts={line} /></p>
        : <div className="ledger-unanswered">{unanswered ?? <p>{line as string[]}</p>}</div>}
    </header>
  );
}

export default memo(Standing);
