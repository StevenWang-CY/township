/**
 * LeanRing — how a town leans, as the mark a mapmaker would put there.
 *
 * One turn of the ring is everyone who lives in town; each arc is the people
 * who lean one way, and the dotted part is whoever has not decided. It is lit
 * from inside, like a window, while something is happening there. The ring
 * never stands alone: whoever draws it says the same in words beside it.
 */
import type { Lean } from "./moments";

interface LeanRingProps {
  lean: readonly Lean[];
  colorOf: (optionId: string) => string;
  undecidedId: string;
  /** Something is happening there now. */
  live?: boolean;
  size?: number;
}

const MID = 14;
const R = 9.4;
const WIDTH = 4.2;
/** Paper between two arcs, in turns. */
const GAP = 0.018;

/** An arc from `a` to `b`, in turns, clockwise from the top. */
function arc(a: number, b: number): string {
  const at = (t: number) => {
    const w = t * Math.PI * 2;
    return `${(MID + Math.sin(w) * R).toFixed(2)} ${(MID - Math.cos(w) * R).toFixed(2)}`;
  };
  // A whole ring is two halves: an arc cannot end where it began.
  if (b - a > 0.999) return `M${at(a)}A${R} ${R} 0 0 1 ${at(a + 0.5)}A${R} ${R} 0 0 1 ${at(a + 0.9999)}`;
  return `M${at(a)}A${R} ${R} 0 ${b - a > 0.5 ? 1 : 0} 1 ${at(b)}`;
}

export default function LeanRing({ lean, colorOf, undecidedId, live = false, size = 28 }: LeanRingProps) {
  const total = lean.reduce((n, l) => n + l.count, 0);
  const shown = lean.filter((l) => l.count > 0);
  const trim = shown.length > 1 ? GAP / 2 : 0;
  const upTo = (i: number) => shown.slice(0, i).reduce((n, l) => n + l.count, 0) / total;
  return (
    <svg className="lean-ring" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <circle className={`lean-ring-ground${live ? " lean-ring-ground--lit" : ""}`} cx={MID} cy={MID} r={13} />
      {total === 0 && <circle className="lean-ring-open" cx={MID} cy={MID} r={R} />}
      {shown.map(({ id }, i) => {
        const from = upTo(i) + trim;
        const d = arc(from, Math.max(from + 0.004, upTo(i + 1) - trim));
        return id === undecidedId
          ? <path key={id} className="lean-ring-open" d={d} />
          : <path key={id} className="lean-ring-arc" d={d} stroke={colorOf(id)} strokeWidth={WIDTH} />;
      })}
    </svg>
  );
}
