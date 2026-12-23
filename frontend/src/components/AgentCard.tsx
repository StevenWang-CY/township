/**
 * AgentCard — one line of the residents list.
 *
 * A face, a name, what they do, where they stand, and what last moved them.
 * Eighty-four of these can be on a page while the town talks, so the row
 * redraws only when something it shows has changed, whatever the caller
 * passes it.
 */
import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useScenario } from "../hooks/useScenario";
import { stanceTier, type StanceTier } from "../lib/stance";
import { typeset } from "../lib/story/cut";
import type { AgentState } from "../types/messages";
import Sparkline, { type SparkPoint } from "./charts/Sparkline";
import Icon from "./Icon";
import { fullName, workWords } from "./person/words";
import Portrait from "./Portrait";

interface AgentCardProps {
  agent: AgentState;
  /** The narrow row of the town's page; the wide one adds their town and path. */
  compact?: boolean;
  /** Said instead of what they do: "In Parsippany for now". */
  note?: string;
  /** What last changed their mind: "Moved after talking with Carlos". */
  cause?: string;
  /** Their opinions so far; the wide row draws the path. */
  history?: SparkPoint[];
  /** The visitor has talked with them. */
  met?: boolean;
  onClick?: () => void;
}

interface RowProps {
  id: string;
  name: string;
  line: string;
  stance: string;
  /** Stance colour, or null while undecided. */
  color: string | null;
  tier: StanceTier;
  cause?: string;
  town?: string;
  history?: SparkPoint[];
  met: boolean;
  compact: boolean;
  onOpen: () => void;
}

/** True for a moment after a stance changes, never on first sight. */
function useJustChanged(value: string): boolean {
  const before = useRef(value);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (before.current === value) return;
    before.current = value;
    setChanged(true);
    const timer = window.setTimeout(() => setChanged(false), 2400);
    return () => window.clearTimeout(timer);
  }, [value]);
  return changed;
}

const Row = memo(function Row({ id, name, line, stance, color, tier, cause, town, history, met, compact, onOpen }: RowProps) {
  const { optionColor } = useScenario();
  const changed = useJustChanged(stance);
  return (
    <button
      type="button"
      className={`resident-card resident-card--${compact ? "compact" : "full"}${changed ? " resident-card--changed" : ""}`}
      onClick={onOpen}
    >
      <Portrait agentId={id} size={compact ? 38 : 44} />
      <span className="resident-words">
        <span className="resident-top">
          <span className="resident-name">
            {name}
            {met && <span className="resident-met"><Icon name="talk" size={13} title="You have talked" /></span>}
          </span>
          <span
            className={`stance${color === null ? " stance--undecided" : tier === "firm" || tier === "certain" ? " stance--sure" : ""}`}
            style={color === null ? undefined : { "--stance": color } as CSSProperties}
          >
            {stance}
          </span>
        </span>
        <span className="resident-line">{town ? `${line} · ${town}` : line}</span>
        {cause && <span className="resident-cause">{cause}</span>}
      </span>
      {history && history.length > 1 && <Sparkline points={history} colorFor={optionColor} title={`${name}, from the first day to now`} />}
    </button>
  );
});

export default function AgentCard({ agent, compact = false, note, cause, history, met = false, onClick }: AgentCardProps) {
  const navigate = useNavigate();
  const { townMeta, optionColor, optionLabel, undecidedId } = useScenario();
  const candidate = agent.opinion?.candidate || undecidedId;
  const undecided = candidate === undecidedId;

  // Callers pass a new function every time; the row keeps one that finds it.
  const latest = useRef(onClick);
  useEffect(() => { latest.current = onClick; });
  const open = useCallback(() => {
    if (latest.current) latest.current();
    else navigate(`/town/${agent.town}`);
  }, [navigate, agent.town]);

  return (
    <Row
      id={agent.id}
      name={fullName(agent)}
      line={note ?? workWords(agent.occupation)}
      stance={optionLabel(candidate)}
      color={undecided ? null : optionColor(candidate)}
      tier={stanceTier({ confidence: agent.opinion?.confidence ?? 0, undecided })}
      cause={cause && typeset(cause)}
      town={compact ? undefined : townMeta(agent.town).short}
      history={compact ? undefined : history}
      met={met}
      compact={compact}
      onOpen={open}
    />
  );
}
