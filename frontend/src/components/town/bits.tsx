/** Small pieces the town's page is set with. */
import { useEffect, useState, type CSSProperties } from "react";
import { useScenario } from "../../hooks/useScenario";
import Portrait from "../Portrait";

/** A stance: its ring and its word. Never one without the other. */
export function Stance({ id, sure = true }: { id: string | null | undefined; sure?: boolean }) {
  const { optionColor, optionLabel, undecidedId } = useScenario();
  const undecided = !id || id === undecidedId;
  return (
    <span
      className={`stance${undecided ? " stance--undecided" : sure ? " stance--sure" : ""}`}
      style={undecided ? undefined : { "--stance": optionColor(id) } as CSSProperties}
    >
      {optionLabel(id)}
    </span>
  );
}

/** Someone's face, in the ring they stand in when that is known. */
export function Face({ id, option, size = 32 }: { id: string; option?: string | null; size?: number }) {
  const { optionColor, undecidedId } = useScenario();
  return (
    <Portrait
      agentId={id}
      size={size}
      ringColor={option ? optionColor(option) : undefined}
      ringTier={option === undecidedId ? "undecided" : "firm"}
    />
  );
}

/** Keep showing the last thing for a moment after it goes, so it can leave. */
export function useLinger<T>(value: T | null, ms: number): { value: T | null; leaving: boolean } {
  const [shown, setShown] = useState<T | null>(value);
  if (value !== null && value !== shown) setShown(value);
  useEffect(() => {
    if (value !== null) return;
    const timer = window.setTimeout(() => setShown(null), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return { value: value ?? shown, leaving: value === null && shown !== null };
}
