/**
 * useTownStage — a town, open in this element.
 *
 * Fetches the game the first time it is needed, borrows the one that is running
 * (game/host), starts the right town in it, and sets a driver between the
 * record and the scene for as long as it shows.
 */
import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { useFeed } from "../../context/WebSocketContext";
import { useUserProfile } from "../../context/UserProfileContext";
import { useEngine } from "../../demo/DemoPlayerContext";
import type { TownScene } from "../../game/TownScene";
import { useScenario } from "../../hooks/useScenario";
import { useTownData } from "../../hooks/useTownData";
import { clockTime } from "../../lib/calendar";
import type { ElectionFrame } from "../../lib/townState";
import { openStage } from "../../pages";
import type { AgentState, TownId } from "../../types/messages";

export interface TownStage {
  /** Null until the town is standing. */
  scene: TownScene | null;
  error: "failed" | "slow" | null;
  retry: () => void;
}

type Game = Awaited<ReturnType<typeof openStage>>;
/** Kept for the visit: a town that is opened again opens at once. */
let game: Game | null = null;

function useGame(): Game | null {
  const [state, setState] = useState<{ game: Game | null; lost?: Error }>({ game });
  useEffect(() => {
    if (state.game) return;
    let here = true;
    openStage().then((it) => {
      game = it;
      if (here) setState({ game: it });
    }, (lost: Error) => { if (here) setState({ game: null, lost }); });
    return () => { here = false; };
  }, [state.game]);
  // Its file is gone, like any page's can be: Boundary knows what to do.
  if (state.lost) throw state.lost;
  return state.game;
}

/** What the election needs to know about the scenario, by reference. */
export function useElectionFrame(): ElectionFrame {
  const scen = useScenario();
  return useMemo(() => ({
    undecidedId: scen.undecidedId,
    labels: Object.fromEntries(scen.optionIds.map((id) => [id, scen.optionLabel(id)])),
    roundPlan: scen.roundPlan,
    totalRounds: scen.totalRounds,
  }), [scen]);
}

export function useTownStage(parent: RefObject<HTMLElement | null>, town: TownId, roster: AgentState[]): TownStage {
  const scen = useScenario();
  const feed = useFeed();
  const engine = useEngine();
  const frame = useElectionFrame();
  const { preferences } = useUserProfile();
  const { data, loading } = useTownData();
  const stage = useGame();
  const [scene, setScene] = useState<TownScene | null>(null);
  const [failure, setFailure] = useState<{ of: string; error: NonNullable<TownStage["error"]> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const meta = scen.townMeta(town);
  const mapPath = meta.map?.path;
  // A failure belongs to the opening it happened to.
  const opening = `${scen.scenario.id}|${town}|${attempt}`;
  useEffect(() => {
    // The ground is drawn from the town's own places: wait for them, once.
    if (loading || !stage || !parent.current) return;
    const leave = stage.openTown({
      parent: parent.current,
      key: [scen.scenario.id, town, mapPath ?? ""].join("|"),
      data: {
        scenarioId: scen.scenario.id,
        townId: town,
        mapPath,
        town: data[town] ?? null,
        reducedMotion: preferences.reducedMotion,
        population: Number(String(meta.population ?? "").replace(/[^0-9]/g, "")) || undefined,
        // When the day begins here.
        startClock: clockTime(scen.roundPlan[0]?.clock) ?? undefined,
        seasonDate: scen.scenario.dates?.decision_day,
        cast: scen.cast,
      },
      onReady: setScene,
      onError: (error) => setFailure({ of: opening, error }),
    });
    return () => {
      leave();
      setScene(null);
    };
    // The rest is read once, when the town opens; preferences follow below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, scen.scenario.id, town, mapPath, loading, attempt]);

  // Between towns there is a moment when the last scene is closed and the next
  // is not open. Nobody may be put on a stage that has been taken down.
  useEffect(() => {
    if (!stage || !scene?.scene.isActive()) return;
    const driver = new stage.StageDriver({ scene, town, name: scen.townMeta(town).name, feed, engine, frame, colorOf: scen.optionColor, roster: () => roster });
    return () => driver.destroy();
  }, [stage, scene, town, feed, engine, frame, scen, roster]);

  useEffect(() => { scene?.setReducedMotion(preferences.reducedMotion); }, [scene, preferences.reducedMotion]);

  const retry = useCallback(() => {
    stage?.forgetTown();
    setAttempt((n) => n + 1);
  }, [stage]);
  return { scene, error: !scene && failure?.of === opening ? failure.error : null, retry };
}
