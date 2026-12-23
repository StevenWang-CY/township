import type { InfluenceRef } from "../types/messages";

/** Did a cited push go the way of the change? Runs that name the argument
 *  behind a push say so outright: "toward" is toward where they now stand.
 *  Older ones filed whatever talked somebody out of a choice as "away". */
export const wentAlong = (x: Pick<InfluenceRef, "direction" | "argument_id">, letGo: boolean): boolean =>
  x.direction === (letGo && x.argument_id === undefined ? "away" : "toward");
