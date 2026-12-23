/**
 * Mark — two neighbors, one at the window and one at the door.
 *
 * After the name they close its quotation. Alone, while something is on its
 * way, they take turns: one light, then the other.
 */
import { MARK, MARK_SMALL } from "../lib/mark";

export default function Mark({ height, talking = false }: { height: number; talking?: boolean }) {
  const m = height < 26 ? MARK_SMALL : MARK;
  return (
    <svg className={`mark${talking ? " mark--talking" : ""}`} viewBox={`0 0 ${m.w} ${m.h}`} height={height} width={(height * m.w) / m.h} aria-hidden="true">
      <path d={m.house} />
      <path className="mark-light" d={m.window} />
      <g transform={`translate(${m.next})`}>
        <path d={m.house} />
        <path className="mark-light mark-light--door" d={m.door} />
      </g>
    </svg>
  );
}
