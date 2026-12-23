/**
 * BallotBar — a tally as one line: a segment per answer, as long as the
 * number of residents who gave it, and the undecided drawn like everybody
 * else. Counts, never shares: these are a few dozen invented people, not a
 * sample of anybody.
 */
import type { CSSProperties } from "react";
import { useScenario } from "../../hooks/useScenario";

interface BallotBarProps {
  counts: Record<string, number>;
  /** The line alone, for a list where the answers are named elsewhere. */
  compact?: boolean;
}

export default function BallotBar({ counts, compact = false }: BallotBarProps) {
  const { stanceIds, undecidedId, optionColor, optionLabel } = useScenario();
  const tally = stanceIds.map((id) => ({ id, n: counts[id] ?? 0, undecided: id === undecidedId })).filter((t) => t.n > 0);
  if (tally.length === 0) return <p className="ballot-bar-none">Nobody has been counted yet.</p>;
  return (
    <div className={`ballot-bar${compact ? " ballot-bar--compact" : ""}`}>
      <div className="ballot-bar-line" role="img" aria-label={tally.map((t) => `${optionLabel(t.id)} ${t.n}`).join(", ")}>
        {tally.map((t) => <span key={t.id} className={t.undecided ? "is-undecided" : undefined} title={`${optionLabel(t.id)}: ${t.n}`} style={{ flexGrow: t.n, ...(!t.undecided && { background: optionColor(t.id) }) }} />)}
      </div>
      {!compact && (
        <ul className="ballot-bar-names">
          {tally.map((t) => (
            <li key={t.id} data-stance-id={t.id} data-stance-count={t.n} className={`stance ${t.undecided ? "stance--undecided" : "stance--sure"}`} style={{ "--stance": optionColor(t.id) } as CSSProperties}>
              <b className="num">{t.n}</b> {optionLabel(t.id)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
