/** Weave — a stream's threads as strokes, everybody or one person alone. */
import { useScenario } from "../../hooks/useScenario";
import { drawThread, type Crossing } from "./model/stream";

interface WeaveProps {
  drawing: { weave: Array<{ stance: string; d: string }>; turns: Crossing[] };
  /** Whoever is being followed: the rest step back. */
  alone: ReturnType<typeof drawThread> | null;
  /** Width of a thread. */
  thread: number;
}

export default function Weave({ drawing, alone, thread }: WeaveProps) {
  const { optionColor, undecidedId } = useScenario();
  const dye = (stance: string) => (stance === undecidedId
    ? { className: "lg-thread lg-thread--undecided" }
    : { className: "lg-thread", stroke: optionColor(stance) });
  return (
    <>
      <g className={alone ? "lg-river-others" : undefined}>
        {drawing.weave.map((w) => <path key={w.stance} d={w.d} strokeWidth={thread} {...dye(w.stance)} />)}
        {drawing.turns.map((t) => (
          <g key={`${t.id}-${t.column}`}>
            <path d={t.d} className="lg-thread-halo" strokeWidth={thread + 3} />
            <path d={t.d} strokeWidth={thread} {...dye(t.to)} />
          </g>
        ))}
      </g>
      {alone && (
        <g className="lg-river-alone">
          {alone.runs.map((r, i) => <path key={i} d={r.d} strokeWidth={thread + 1.4} {...dye(r.stance)} />)}
          {alone.turns.map((t) => <path key={t.column} d={t.d} strokeWidth={thread + 1.4} {...dye(t.to)} />)}
        </g>
      )}
    </>
  );
}
