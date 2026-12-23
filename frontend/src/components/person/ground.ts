/**
 * ground — what lies under somebody's feet.
 *
 * A contact shadow, and the ring that says where they stand: it closes as
 * they grow sure, and is dotted while they cannot decide. Two people written
 * as one share it. Drawn in texels, one at a time, like the people.
 */

/** Texels between two people standing together. */
export const APART = 13;

const REACH = 11.2;
const DEPTH = 4.6;

export interface Ring {
  /** Stance colour, or null while undecided. */
  color: string | null;
  confidence: number;
}

export interface GroundSpec {
  /** Where each of them stands. */
  feet: readonly number[];
  y: number;
  /** Left out for somebody with no stance to show. */
  ring?: Ring;
  /** Line colour for the undecided. */
  ink: string;
}

export function paintGround(ctx: CanvasRenderingContext2D, { feet, y: cy, ring, ink }: GroundSpec): void {
  const west = Math.min(...feet);
  const east = Math.max(...feet);
  const cx = (west + east) / 2;
  const rx = REACH + (east - west) / 2;
  const dot = (x: number, y: number, fill: string, alpha: number) => {
    ctx.fillStyle = fill;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, y, 1, 1);
  };
  const closed = Math.max(0.1, Math.min(1, (ring?.confidence ?? 0) / 100));

  for (let y = Math.floor(cy - DEPTH - 1); y <= Math.ceil(cy + DEPTH + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const inside = ((x - cx) / (rx - 0.6)) ** 2 + ((y - cy) / 4.2) ** 2;
      // A breath of colour on the ground, deeper with certainty.
      if (ring?.color && inside < 1) dot(x, y, ring.color, (0.1 + 0.16 * closed) * (0.55 + 0.45 * inside));
      const shade = Math.min(...feet.map((f) => ((x - f) / 8) ** 2 + ((y - cy) / 3) ** 2));
      if (shade < 1) dot(x, y, "black", shade < 0.45 ? 0.26 : 0.13);
    }
  }

  if (ring) {
    // From the front of the feet round both sides to the back.
    const drawn = new Set<string>();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI;
      for (const side of [1, -1]) {
        const x = Math.round(cx + side * Math.sin(a) * rx);
        const y = Math.round(cy + Math.cos(a) * DEPTH);
        if (drawn.has(`${x},${y}`)) continue;
        const nth = drawn.size;
        drawn.add(`${x},${y}`);
        const shut = i / 360 <= closed;
        if (!ring.color) {
          if (nth % 4 < 2) dot(x, y, ink, 0.62);
        } else if (shut || nth % 3 === 0) {
          dot(x, y, ring.color, shut ? 0.9 : 0.4);
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

export type Light = "morning" | "day" | "evening" | "night";

/** The light a picture of somebody is set in. */
export function lightAt(hour: number): Light {
  if (hour < 5.5 || hour >= 19.75) return "night";
  if (hour < 10) return "morning";
  return hour < 17 ? "day" : "evening";
}
