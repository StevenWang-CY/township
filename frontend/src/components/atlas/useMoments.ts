/**
 * useMoments — every town's moment, kept still while nothing changes.
 *
 * The replay speaks up to ten times a second. A town that has not changed
 * since the last word keeps the very same object, so its lettering, its
 * postcard and its signpost have nothing to redraw.
 */
import { useMemo } from "react";
import { useWs } from "../../context/WebSocketContext";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import { shallow } from "../../lib/store";
import type { TownStory } from "../../lib/story/types";
import type { AgentState, TownId } from "../../types/messages";
import { keeper, momentsOf, type TownMoment } from "./moments";

export type TownStories = Partial<Record<TownId, TownStory | null>>;

const NOBODY: AgentState[] = [];
const storyOf = (view: EngineView) => view.story;

/**
 * @param stories each town's cut, where the recording has one. The story the
 *   replay is telling is always included.
 * @param roster who lives here, for a live town that has not started yet.
 */
export function useMoments(stories?: TownStories, roster: AgentState[] = NOBODY): Record<TownId, TownMoment> {
  const scen = useScenario();
  const playing = usePlayback(storyOf, null);
  const read = useMemo(() => {
    const steady = keeper();
    const told = playing ? { [playing.town]: playing, ...stories } : stories;
    return (state: WsState) => {
      const applied = Object.values(state.agents);
      const known = applied.length > 0 ? applied : Object.values(state.agentRoster);
      return steady(momentsOf({
        state,
        residents: known.length > 0 ? known : roster,
        towns: scen.scenario.towns,
        stories: told,
        plan: (round) => state.runPlan.find((r) => r.round === round),
        today: state.calendar,
        stanceIds: scen.stanceIds,
        undecidedId: scen.undecidedId,
        labelOf: scen.optionLabel,
      }));
    };
  }, [scen, stories, playing, roster]);
  return useWs(read, shallow);
}
