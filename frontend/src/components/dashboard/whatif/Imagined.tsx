/** Imagined — what the scenario keeps that has not happened. */
import { memo } from "react";
import { REPO_URL } from "../../../demo/demoMode";
import { typeset } from "../../../lib/story/cut";
import { useImagined } from "./useImagined";

/** `onUse` puts one to a live town. A recording has already said all it will. */
function Imagined({ scenarioId, onUse }: { scenarioId: string; onUse?: (text: string) => void }) {
  const list = useImagined(scenarioId);
  if (list.length === 0) return null;
  return (
    <section className="ledger-section ledger-column" aria-labelledby="imagined-title">
      <header className="lg-section-head">
        <h2 id="imagined-title" className="title">What never happened</h2>
        <p className="lg-section-lede">
          {onUse ? "These are made up. Put one to the residents as it is, or change it first."
            : <>These are made up, and nobody in this recording has heard them. In a town of your own you can put any of them to the residents, or write another. <a href={REPO_URL} target="_blank" rel="noreferrer">Run Township on your own computer</a>.</>}
        </p>
      </header>
      <ul className="wi-imagined">
        {list.map((x) => (
          <li key={x.id}>
            <details>
              <summary>{typeset(x.name)}</summary>
              <p>{typeset(x.description)}</p>
              {onUse && <button type="button" className="btn" onClick={() => onUse(x.description)}>Use this one</button>}
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default memo(Imagined);
