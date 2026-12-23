/** The head of the page: where we are, and when. */
import type { ReactNode } from "react";
import { useWs } from "../../context/WebSocketContext";
import { usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import type { WsState } from "../../hooks/useWebSocket";
import { useScenario } from "../../hooks/useScenario";
import { useIsPhone } from "../../lib/breakpoints";
import { electionCountdown, formatDate } from "../../lib/calendar";
import { shallow } from "../../lib/store";
import type { WeatherKind } from "../../types/messages";
import Icon, { type IconName } from "../Icon";
import { clockWords } from "../person/words";

const now = (s: WsState) => ({
  date: s.calendar?.date ?? null, hour: s.worldClock.hour, minute: s.worldClock.minute, weather: s.weather,
});

/** A story knows its first day before the first event of it has happened. */
const firstDayOf = (v: EngineView) => v.story?.days[0]?.date ?? null;
const SKY: Record<WeatherKind, { icon: IconName; words: string }> = {
  clear: { icon: "sun", words: "clear" },
  cloudy: { icon: "cloud", words: "overcast" },
  rain: { icon: "rain", words: "rain" },
  snow: { icon: "snow", words: "snow" },
  fog: { icon: "fog", words: "fog" },
};

/** How far the vote is, in the scenario's own words. */
export function useCountdown(date: string | null): string | null {
  const scen = useScenario();
  return electionCountdown(date ? { date } : null, scen.scenario.campaign?.election_date ?? scen.scenario.dates?.decision_day ?? null,
    scen.decisionKind === "election" ? {} : { label: "The vote is", on: "The day of the vote", after: "vote" });
}

export default function TownMast({ name, children }: { name: string; children?: ReactNode }) {
  const { date: today, hour, minute, weather } = useWs(now, shallow);
  const firstDay = usePlayback(firstDayOf, null);
  const date = today ?? firstDay;
  const countdown = useCountdown(date);
  const dark = hour >= 20 || hour < 6;
  const sky = SKY[weather] ?? SKY.clear;
  const style = useIsPhone() ? "short" : "long";
  return (
    <header className="mast">
      {children}
      <h1 className="title mast-name">{name}</h1>
      <p className="mast-when">
        <Icon name={weather === "clear" && dark ? "moon" : sky.icon} size={15} />
        <span className="num">{[formatDate(date, { weekday: style, month: style }), clockWords(hour, minute)].filter(Boolean).join(", ")}</span>
        {weather !== "clear" && <span className="mast-sky">{sky.words}</span>}
      </p>
      {countdown && <p className="mast-left">{countdown}</p>}
    </header>
  );
}
