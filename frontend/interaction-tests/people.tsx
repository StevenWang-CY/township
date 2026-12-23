/**
 * One component at a time, over a small run: ?show=person&id=ada&at=15
 * Whatever a component calls back with is printed in the page, so a test reads
 * it the way a person would.
 */
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AgentCard from "../src/components/AgentCard";
import Journal from "../src/components/Journal";
import LandmarkCard from "../src/components/LandmarkCard";
import OnboardingView from "../src/components/OnboardingView";
import PersonPage from "../src/components/person/PersonPage";
import { EVENTS as OLDER, NEWER, ROSTER } from "../src/components/person/testing/smallRun";
import ProximityCard from "../src/components/ProximityCard";
import Tutorial, { type LessonStage } from "../src/components/Tutorial";
import { ScenarioProvider } from "../src/context/ScenarioContext";
import { UserProfileProvider } from "../src/context/UserProfileContext";
import { initialState, replayReducer } from "../src/hooks/useWebSocket";
import "../src/styles/index.css";

const query = new URLSearchParams(location.search);
const ask = (key: string, otherwise = "") => query.get(key) ?? otherwise;
const EVENTS = ask("run") === "newer" ? NEWER : OLDER;

function useRun(at: number) {
  return useMemo(() => EVENTS.slice(0, at).reduce((s, payload) => replayReducer(s, { type: "EVENT", payload }), initialState), [at]);
}

function Person({ tell }: { tell: (what: string) => void }) {
  const [at, setAt] = useState(Number(ask("at", String(EVENTS.length))));
  const [id, setId] = useState(ask("id", "ada"));
  const [following, setFollowing] = useState(false);
  const ws = useRun(at);
  const live = ask("live") === "1";
  const agent = ws.agents[id] ?? ROSTER[id];
  return (
    <>
      <button type="button" onClick={() => setAt(EVENTS.length)}>To the end</button>
      <div className="page-body" style={{ width: 360, background: "var(--color-surface-3)" }}>
        <PersonPage
          ws={ws} agent={ask("vote") === "0" ? { ...agent, can_vote: false } : agent} people={ROSTER}
          following={following} onFollow={live ? undefined : (on) => { setFollowing(on); tell(`follow ${on}`); }}
          onGoTo={live ? undefined : (index) => tell(`go to ${index}`)} onTalk={live ? () => tell("talk") : undefined}
          onOpenPerson={(who) => { setId(who); tell(`open ${who}`); }} onClose={() => tell("close")}
        />
      </div>
    </>
  );
}

function Residents({ tell }: { tell: (what: string) => void }) {
  const [asked, setAsked] = useState(0);
  const ws = useRun(EVENTS.length);
  return (
    <>
      <button type="button" onClick={() => setAsked((n) => n + 1)}>Another event</button>
      <ul className="residents" style={{ width: 340, listStyle: "none" }}>
        {Object.values(ws.agents).map((a) => (
          <li key={a.id}><AgentCard agent={{ ...a }} compact met={a.id === "bo"} cause={a.id === "ada" ? "Moved after talking with Bo" : undefined} onClick={() => tell(`open ${a.id} after ${asked}`)} /></li>
        ))}
      </ul>
    </>
  );
}

/** A street with nobody in it but you. The test moves you. */
class Street implements LessonStage {
  private heard = new Map<string, Set<(arg: never) => void>>();
  you = { x: 200, y: 300, crownY: () => this.you.y - 28 };
  events = {
    on: (event: string, fn: (arg: never) => void) => { this.heard.set(event, (this.heard.get(event) ?? new Set()).add(fn)); },
    off: (event: string, fn: (arg: never) => void) => { this.heard.get(event)?.delete(fn); },
  };
  tell(event: string, arg?: unknown) { for (const fn of [...(this.heard.get(event) ?? [])]) fn(arg as never); }
  walk(px: number) { for (let i = 0; i < 10; i++) { this.you.x += px / 10; this.tell("postupdate"); } }
  getPlayerSprite() { return this.you; }
  screenFromWorld(x: number, y: number) { return { x, y }; }
}
const street = new Street();
(window as unknown as { __street: Street }).__street = street;

function Stage({ tell }: { tell: (what: string) => void }) {
  const show = ask("show");
  return (
    <div className="stage" style={{ position: "relative", height: 520 }}>
      {show === "near" && <div className="walk-up" style={{ transform: "translate(240px, 200px)" }}><ProximityCard agent={ROSTER.bo} stale={ask("stale") === "1"} onTalk={() => tell("talk")} /></div>}
      {show === "place" && (
        <LandmarkCard
          name="Library" residents={ask("empty") ? [] : [ROSTER.ada, ROSTER.bo]} onClose={() => tell("close")} onTalk={(who) => tell(`talk ${who}`)}
          lines={ask("empty") ? [] : EVENTS.flatMap((e) => (e.type === "agent_speech" ? [e] : []))}
        />
      )}
      {show === "lesson" && <Tutorial scene={street} />}
    </div>
  );
}

function Pages() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>Open journal</button><Journal open={open} onClose={() => setOpen(false)} /></>;
}

function Where() {
  return <output aria-label="Where">{useLocation().pathname}</output>;
}

function Fixture() {
  const [told, tell] = useState("");
  const show = ask("show", "person");
  return (
    <main>
      <output aria-label="Told">{told}</output>
      {show === "person" ? <Person tell={tell} />
        : show === "residents" ? <Residents tell={tell} />
        : show === "journal" ? <Pages />
        : show === "arriving" ? <Routes><Route path="/" element={<OnboardingView />} /><Route path="*" element={<Where />} /></Routes>
        : <Stage tell={tell} />}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><ScenarioProvider><UserProfileProvider><MemoryRouter><Fixture /></MemoryRouter></UserProfileProvider></ScenarioProvider></StrictMode>,
);
