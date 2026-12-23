/**
 * Vehicle — what carries you across the map: three cars where there is a
 * railway, a bus where there is a road. Cut from the page's own paper and
 * outlined in its ink, seen from above, with a lamp in front.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

interface VehicleProps {
  kind: "rail" | "road";
  line: RefObject<SVGPathElement | null>;
  /** 0 at the town left, 1 at the town reached. */
  progress: number;
  /** Drawn this much larger than life, on a map too small to see it. */
  size: number;
}

const TRAIN = { cars: 3, length: 27, width: 12, gap: 4 };
const BUS = { cars: 1, length: 32, width: 15, gap: 0 };

export default function Vehicle({ kind, line, progress, size }: VehicleProps) {
  const cars = useRef<SVGGElement>(null);
  const { cars: count, length, width, gap } = kind === "rail" ? TRAIN : BUS;

  useLayoutEffect(() => {
    const path = line.current;
    if (!path || !cars.current) return;
    const total = path.getTotalLength();
    const train = (count * length + (count - 1) * gap) * size;
    const head = train / 2 + progress * (total - train);
    [...cars.current.children].forEach((car, i) => {
      const at = head + train / 2 - (length / 2 + i * (length + gap)) * size;
      const a = path.getPointAtLength(Math.max(0, at - 3));
      const b = path.getPointAtLength(Math.min(total, at + 3));
      const turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      car.setAttribute("transform", `translate(${((a.x + b.x) / 2).toFixed(2)} ${((a.y + b.y) / 2).toFixed(2)}) rotate(${turn.toFixed(2)}) scale(${size.toFixed(3)})`);
    });
  }, [line, progress, size, count, length, gap]);

  return (
    <g ref={cars} className="travel-cars">
      {Array.from({ length: count }, (_, i) => (
        <g key={i}>
          {i === 0 && <circle className="travel-lamp" cx={length / 2 + 6} r={13} />}
          <rect x={-length / 2} y={-width / 2} width={length} height={width} rx={i === 0 ? 4.5 : 2.5} />
          <path d={i === 0 ? `M${length / 2 - 7} ${-width / 2 + 2.5}v${width - 5}` : `M${-length / 2 + 5} 0h${length - 10}`} />
        </g>
      ))}
    </g>
  );
}
