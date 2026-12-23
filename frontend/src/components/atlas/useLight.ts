/** useLight — the sky over the whole district, at the replay's own hour. */
import { useMemo } from "react";
import { useWs } from "../../context/WebSocketContext";
import { daylightAt, type Daylight } from "../../game/town/daylight";
import type { WsState } from "../../hooks/useWebSocket";
import { shallow } from "../../lib/store";

const skyOf = (s: WsState) => ({ hour: s.worldClock.hour + s.worldClock.minute / 60, weather: s.weather });

export function useLight(): Daylight {
  const { hour, weather } = useWs(skyOf, shallow);
  return useMemo(() => daylightAt(hour, weather), [hour, weather]);
}
