/**
 * PersonPlate — somebody, standing there as themselves.
 *
 * The page's one picture: the resident in the light of the hour, on the ring
 * that lies under their feet in town, with a thought they have told nobody.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useScenario } from "../../hooks/useScenario";
import type { Stance } from "../../game/people/acting";
import { useIsPhone } from "../../lib/breakpoints";
import { quoted } from "../../lib/story/cut";
import { Figure } from "../Portrait";
import { knit } from "../town/knit";
import { APART, lightAt, paintGround } from "./ground";

const RING_W = 26;
const RING_H = 12;

function Ground({ color, confidence, two, scale }: { color: string | null; confidence: number; two: boolean; scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = RING_W + (two ? APART : 0);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const middle = (width - 1) / 2;
    ctx.clearRect(0, 0, width, RING_H);
    paintGround(ctx, {
      feet: two ? [middle - APART / 2, middle + APART / 2] : [middle],
      y: (RING_H - 1) / 2,
      ring: { color, confidence },
      ink: getComputedStyle(canvas).color,
    });
  }, [color, confidence, two, width]);
  return <canvas ref={ref} className="person-ground" width={width} height={RING_H} aria-hidden="true" style={{ width: width * scale, height: RING_H * scale }} />;
}

interface PersonPlateProps {
  agentId: string;
  /** Stance colour, or null while undecided. */
  color: string | null;
  confidence: number;
  stance: Stance;
  hour: number;
  thought: string | null;
  /** Controls that sit on the picture. */
  children?: ReactNode;
}

export default function PersonPlate({ agentId, color, confidence, stance, hour, thought, children }: PersonPlateProps) {
  const { cast } = useScenario();
  const look = cast.lookOf(agentId);
  const partner = cast.partnerOf(agentId);
  // On a phone the name should be on the first page too.
  const scale = useIsPhone() || partner ? 4 : 5;
  return (
    <div className="plate person-plate" data-light={lightAt(hour)}>
      <div className={`person-set${partner ? " person-set--two" : ""}`} style={{ "--texel": `${scale}px` } as CSSProperties}>
        <Ground color={color} confidence={confidence} two={!!partner} scale={scale} />
        <Figure className="person-body" look={look} scale={scale} stance={stance} seed={agentId} />
        {partner && <Figure className="person-body person-body--mate" look={partner} scale={scale} seed={`${agentId}+`} />}
      </div>
      {thought && (
        <p className="person-thought">
          <span className="sr-only">A private thought: </span>
          {knit(quoted(thought))}
        </p>
      )}
      {children}
    </div>
  );
}
