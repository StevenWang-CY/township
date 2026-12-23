import { describe, expect, it } from "vitest";
import { initialState, type WsState } from "../hooks/useWebSocket";
import { heardToday, listenedTo } from "./townState";

const edge = (from: string | null, to: string, weight: number, day: number | null = 2) =>
  ({ ref: "r", kind: "conversation", from, to, direction: "toward", weight, round: 1, day }) as WsState["influenceEdges"][number];
const on = (day: number | null, influenceEdges: WsState["influenceEdges"]) =>
  ({ ...initialState, calendar: day === null ? null : { day } as WsState["calendar"], influenceEdges });

describe("who people listened to", () => {
  it("counts what one person took from another today, and nothing else", () => {
    const edges = [edge("ana", "ben", 0.5), edge("ana", "ben", 0.4, 1), edge(null, "ben", 0.9), edge("ben", "ben", 0.3), edge("cy", "ana", 0)];
    expect(heardToday(on(2, edges))).toEqual([{ from: "ana", to: "ben", weight: 0.5 }]);
  });

  it("treats a recording without a calendar as a single day", () => {
    expect(heardToday(on(null, [edge("ana", "ben", 0.5, null), edge("cy", "ben", 0.2, null)]))).toHaveLength(2);
  });

  it("puts whoever moved the most people first, and their closest listener first", () => {
    expect(listenedTo([
      { from: "cy", to: "ana", weight: 0.9 },
      { from: "ana", to: "ben", weight: 0.2 }, { from: "ana", to: "dee", weight: 0.3 }, { from: "ana", to: "ben", weight: 0.4 },
    ])).toEqual([{ id: "ana", by: ["ben", "dee"] }, { id: "cy", by: ["ana"] }]);
  });
});
