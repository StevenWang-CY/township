import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { LiveFeed, type WsState } from "../hooks/useWebSocket";
import { playerOf, useReplayEngine } from "../hooks/useDemoFeed";
import { DemoPlayerContext } from "../demo/DemoPlayerContext";
import { DEMO_MODE } from "../demo/demoMode";
import { useScenarioContext } from "./ScenarioContext";
import type { Cast } from "../game/people/cast";
import type { TownFeed } from "../game/StageDriver";
import { useSelected, type Same, type Store } from "../lib/store";

/**
 * The run, however it reaches us.
 *
 * Live, that is one WebSocket for the whole app; in the hosted replay it is a
 * recording played through the identical reducer with no backend at all.
 * Both are a `RunFeed`: the exact state, each event as it happens, and a
 * slower beat for rendering. Everything downstream reads the same thing.
 *
 *   useWs(select)          one part of the state; renders when it changes
 *   useWebSocketContext()  all of it, up to ten times a second
 *   useFeed()              the feed itself, for the stage and the sound
 */
export type RunFeed = TownFeed & Store<WsState>;

const FeedContext = createContext<RunFeed | null>(null);

const rosterOf = (s: WsState) => s.agentRoster;

/** Brief the wardrobe on who everyone is before the street or any portrait
 *  draws them, so a resident without an authored look dresses the same in both. */
function useCastBriefing(cast: Cast, feed: RunFeed) {
  const roster = useSelected(feed, rosterOf);
  useMemo(() => cast.brief(Object.values(roster)), [cast, roster]);
}

function LiveFeedProvider({ children }: { children: ReactNode }) {
  const scen = useScenarioContext();
  const [feed] = useState(() => new LiveFeed());
  useEffect(() => {
    feed.open();
    return feed.close;
  }, [feed]);
  useCastBriefing(scen.cast, feed);
  return <FeedContext.Provider value={feed}>{children}</FeedContext.Provider>;
}

function ReplayFeedProvider({ children }: { children: ReactNode }) {
  const scen = useScenarioContext();
  const scenarioId = scen.scenario.id;
  // Wait for the scenario bootstrap so the feed matches the active scenario.
  const engine = useReplayEngine(scenarioId, !scen.loading, scen.demoFeed?.file ?? null, scen.scenario.towns[0]?.id ?? null);
  const feed = useMemo<RunFeed>(() => ({
    get state() { return engine.state; },
    get: () => engine.view.ws,
    subscribe: engine.subscribe,
    onEvent: (fn) => engine.onEvent(fn),
    onJump: (fn) => engine.onJump(fn),
  }), [engine]);
  const replay = useMemo(() => ({ engine, scenarioId }), [engine, scenarioId]);
  useCastBriefing(scen.cast, feed);
  // Captures and tests drive the replay precisely through this handle.
  useEffect(() => {
    Object.defineProperty(window, "__demoPlayer", { configurable: true, get: () => playerOf(engine, engine.view, scenarioId) });
  }, [engine, scenarioId]);
  return (
    <FeedContext.Provider value={feed}>
      <DemoPlayerContext.Provider value={replay}>{children}</DemoPlayerContext.Provider>
    </FeedContext.Provider>
  );
}

export function WebSocketProvider({ children }: { children: ReactNode }) {
  return DEMO_MODE ? <ReplayFeedProvider>{children}</ReplayFeedProvider> : <LiveFeedProvider>{children}</LiveFeedProvider>;
}

export function useFeed(): RunFeed {
  const feed = useContext(FeedContext);
  if (!feed) throw new Error("useFeed must be used inside <WebSocketProvider>.");
  return feed;
}

/** One part of the run's state. Pass a stable `select`. */
export function useWs<T>(select: (state: WsState) => T, same?: Same<T>): T {
  return useSelected(useFeed(), select, same);
}

export function useWebSocketContext(): WsState {
  const feed = useFeed();
  return useSyncExternalStore(feed.subscribe, feed.get, feed.get);
}
