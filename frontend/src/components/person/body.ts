/** A resident's painted frames, each kept once it has been drawn. */
import { lookKey, type Look } from "../../game/people/look";
import { FRAME_H, FRAME_W, Grid, paintFrame, writeFrame } from "../../game/people/painter";
import { paletteFor } from "../../game/people/palette";
import type { Frame } from "../../game/people/acting";
import { poseAt } from "../../game/people/poses";

const grid = new Grid();
const painted = new Map<string, HTMLCanvasElement>();
/** Two people in every pose they have, several times over. */
const KEPT = 600;

function cell(look: Look, { view, pose, index }: Frame): HTMLCanvasElement {
  const key = `${lookKey(look)}/${view}/${pose}/${index}`;
  const known = painted.get(key);
  if (known) return known;
  paintFrame(grid, look, view, poseAt(pose, index, view, look.elder));
  const image = new ImageData(FRAME_W, FRAME_H);
  writeFrame(grid, paletteFor(look), image.data, FRAME_W, 0, 0);
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  if (painted.size >= KEPT) painted.clear();
  painted.set(key, canvas);
  return canvas;
}

/** Draw one frame with the middle of the body at `x` and its top at `y`. */
export function drawBody(ctx: CanvasRenderingContext2D, look: Look, frame: Frame, x: number, y: number): void {
  const source = cell(look, frame);
  const left = Math.round(x) - FRAME_W / 2;
  if (!frame.flip) return ctx.drawImage(source, left, y);
  ctx.save();
  ctx.translate(left + FRAME_W, y);
  ctx.scale(-1, 1);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}
