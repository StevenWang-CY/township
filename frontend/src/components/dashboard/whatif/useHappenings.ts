/** useHappenings — what reached town in the run in hand, and who said what. */
import { useEffect, useMemo, useState } from "react";
import { useFeed } from "../../../context/WebSocketContext";
import { useEngine } from "../../../demo/DemoPlayerContext";
import type { WsState } from "../../../hooks/useWebSocket";
import { Reader, type Happening } from "./happenings";

/** Read what has downloaded this often, until the recording is all here. */
const LOOK_AGAIN_MS = 300;

interface Book {
  list: readonly Happening[];
  /** Nothing more is on its way. */
  whole: boolean;
}

/** Where everybody stood when the socket's memory of a live run begins. */
function standingBefore({ agentRoster, opinionHistory, eventHistoryStart }: WsState): Map<string, string> {
  const out = new Map<string, string>();
  for (const { id, opinion } of Object.values(agentRoster)) {
    const points = opinionHistory[id] ?? [];
    const last = points.filter((p) => p.eventCursor <= eventHistoryStart).pop();
    const stance = last?.candidate ?? points[0]?.from ?? opinion?.candidate;
    if (stance) out.set(id, stance);
  }
  return out;
}

/** Everything a state still remembers, read from the start. */
function readAll(state: WsState, undecidedId: string): Reader {
  const reader = new Reader(undecidedId, standingBefore(state));
  state.events.forEach((e, i) => reader.read(e, state.eventHistoryStart + i));
  return reader;
}

/**
 * In the replay that is the whole recording, wherever the playhead stands,
 * picked up day by day as it downloads. Live, it is as much of the run as the
 * socket still remembers, and everything after. `past` is a run that ended
 * before this page was opened: what reached town in it comes first.
 */
export function useHappenings(undecidedId: string, past: WsState | null = null): Book {
  const engine = useEngine();
  const feed = useFeed();
  const [book, setBook] = useState<Book>({ list: [], whole: false });

  useEffect(() => {
    let reader = new Reader(undecidedId);
    let timer = 0;
    const tell = (whole: boolean) => setBook((was) => (was.list === reader.list && was.whole === whole ? was : { list: reader.list, whole }));

    if (!engine) {
      const again = () => {
        reader = readAll(feed.state, undecidedId);
        tell(true);
      };
      timer = window.setTimeout(again);
      // What was missed comes all at once, and nobody is told of it piece by piece.
      const deaf = [feed.onJump(again), feed.onEvent((e, at) => {
        reader.read(e, at);
        tell(true);
      })];
      return () => {
        window.clearTimeout(timer);
        for (const stop of deaf) stop();
      };
    }

    const look = () => {
      for (let e = engine.eventAt(reader.next); e; e = engine.eventAt(reader.next)) reader.read(e, reader.next);
      const whole = engine.view.ready && reader.next >= engine.view.duration;
      tell(whole);
      if (!whole) timer = window.setTimeout(look, LOOK_AGAIN_MS);
    };
    look();
    return () => window.clearTimeout(timer);
  }, [engine, feed, undecidedId]);

  const before = useMemo(() => (past ? readAll(past, undecidedId).list : null), [past, undecidedId]);
  return useMemo(() => (before ? { ...book, list: [...before, ...book.list] } : book), [before, book]);
}
