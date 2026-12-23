import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ScenarioProvider } from "../src/context/ScenarioContext";
import { UserProfileProvider, useUserProfile } from "../src/context/UserProfileContext";
import { useLayerStack } from "../src/hooks/useLayerStack";
import ChatPanel from "../src/components/ChatPanel";
import BottomSheet from "../src/components/BottomSheet";
import LiveTransport from "../src/components/LiveTransport";
import ResultsOverlay from "../src/components/ResultsOverlay";
import type { AgentState } from "../src/types/messages";
import "../src/styles/index.css";

const agents: AgentState[] = ["Ada", "Bea"].map((name, i) => ({
  id: `resident-${i === 0 ? "a" : "b"}`,
  name, town: "harbor", occupation: "Librarian", location: "Library",
  current_activity: "idle", initials: name.slice(0, 1), color: "#397C78",
  opinion: { candidate: "undecided", confidence: 30, reasoning: "Listening.", top_issues: [] },
  ...(i === 0 && { top_concerns: ["the cost of the roof (it leaks)"], relationships: { "resident-b": "friend" } }),
}));
const people = Object.fromEntries(agents.map((a) => [a.id, a]));

function UpperLayer({ onClose }: { onClose: () => void }) {
  useLayerStack(true, onClose);
  return <div role="dialog" aria-label="Upper layer" style={{ position: "fixed", zIndex: 9999, inset: 80, background: "white" }}>Upper layer</div>;
}

function Fixture() {
  const { setChatMode } = useUserProfile();
  const [selected, select] = useState<AgentState | null>(null);
  const [results, showResults] = useState(false);
  const [upper, showUpper] = useState(false);
  const [skipAttempts, setSkipAttempts] = useState(0);
  const [skipError, setSkipError] = useState<string | null>(null);
  const [written, setWritten] = useState("");
  // The town opens a conversation from the same key press.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "e" && e.target === document.body) select(agents[0]); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return <main style={{ padding: 24 }}>
    <button onClick={() => select(agents[0])}>Open Ada</button>
    <button onClick={() => select(agents[1])}>Open Bea</button>
    <button onClick={() => setChatMode("auto")}>Use auto mode</button>
    <button onClick={() => showResults(true)}>Show results</button>
    <button onClick={() => showUpper(true)}>Show upper layer</button>
    <output aria-label="Skip attempts">{skipAttempts}</output>
    <div style={{ position: "relative", height: 480, width: 380 }}>
      <BottomSheet label="Town panel">
        <div role="tablist" aria-label="Town sections"><button role="tab" aria-selected="true">Residents</button></div>
        <div className="sidebar-panel"><input aria-label="Search fixture residents" /></div>
      </BottomSheet>
    </div>
    <LiveTransport
      status={{ status: "running", current_round: 1, total_rounds: 8, agents_loaded: 2, day: 1, preset: "campaign" }}
      calendar={null} error={skipError}
      onPause={() => {}} onResume={() => {}} onSpeed={() => {}} onStop={() => true}
      onSkipDay={async () => { setSkipAttempts((n) => n + 1); setSkipError("Connection lost. Try again."); return false; }}
    />
    {results && <ResultsOverlay townId="harbor" onDismiss={() => showResults(false)} results={{
      winner: "yes", source: "opinions", towns: [], swing: [],
      district: { counts: { yes: 2 }, total: 2, undecided: 0, winner: "yes", margin: 2, marginPct: 1 },
    }} />}
    {upper && <UpperLayer onClose={() => showUpper(false)} />}
    <output aria-label="Written down">{written}</output>
    {selected && (
      <ChatPanel
        agent={selected} people={people} playerPresent onClose={() => select(null)}
        onTranscriptChange={(id, lines) => setWritten(`${id}: ${lines.filter((l) => l.role !== "system").map((l) => l.content).join(" / ")}`)}
      />
    )}
  </main>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><ScenarioProvider><UserProfileProvider><MemoryRouter><Fixture /></MemoryRouter></UserProfileProvider></ScenarioProvider></StrictMode>,
);
