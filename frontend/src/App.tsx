import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { ScenarioProvider } from "./context/ScenarioContext";
import { UserProfileProvider, useUserProfile } from "./context/UserProfileContext";
import { WebSocketProvider, useWebSocketContext, useWs } from "./context/WebSocketContext";
import { DEMO_MODE } from "./demo/demoMode";
import { useEngine, usePlayback } from "./demo/DemoPlayerContext";
import type { EngineView } from "./demo/engine";
import { useLayerStack } from "./hooks/useLayerStack";
import { useScenario } from "./hooks/useScenario";
import type { WsState } from "./hooks/useWebSocket";
import Boundary from "./components/Boundary";
import HeaderSettings from "./components/HeaderSettings";
import Icon from "./components/Icon";
import Journal from "./components/Journal";
import Mark from "./components/Mark";
import ProvenanceChip from "./components/ProvenanceChip";
import ResponsibleUseNotice from "./components/ResponsibleUseNotice";
import SoundButton from "./components/SoundButton";
import type { TownStories } from "./components/atlas/useMoments";
import Almanac from "./components/town/Almanac";
import LiveStrip from "./components/town/LiveStrip";

// The game engine is most of what there is to download. Only the town pages
// carry it; every page loads its own code when it is first opened.
const TownView = lazy(() => import("./components/TownView"));
const OnboardingView = lazy(() => import("./components/OnboardingView"));
const DistrictMap = lazy(() => import("./components/DistrictMap"));
const Dashboard = lazy(() => import("./components/Dashboard"));
const GodsView = lazy(() => import("./components/GodsView"));

/** A town this scenario has. Any other address leads to the front door. */
function TownPage() {
  const { townId } = useParams<{ townId: string }>();
  const { scenario } = useScenario();
  return !townId || scenario.towns.some((t) => t.id === townId) ? <TownView /> : <Navigate to="/" replace />;
}

const readyOf = (v: EngineView) => v.ready;

/** The map tells every town's story, not only the one now playing. */
function MapPage() {
  const engine = useEngine();
  const ready = usePlayback(readyOf, false);
  const [stories, setStories] = useState<TownStories>();
  useEffect(() => {
    let here = true;
    if (engine && ready) void engine.allStories().then((all) => { if (here) setStories(all); });
    return () => { here = false; };
  }, [engine, ready]);
  return <DistrictMap stories={stories} />;
}

/** Pages that show the whole run follow all of it. */
function DashboardPage() { return <Dashboard ws={useWebSocketContext()} />; }
function GodsViewPage() { return <GodsView ws={useWebSocketContext()} />; }

const connectedOf = (s: WsState) => s.connected;

function AppShell() {
  const connected = useWs(connectedOf);
  const scen = useScenario();
  const { pathname } = useLocation();
  const { isOnboarded, preferences } = useUserProfile();
  // Open on the page it was opened on, and nowhere else.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menuOpen = menuAt === pathname;
  const [journalOpen, setJournalOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useLayerStack(menuOpen, () => {
    setMenuAt(null);
    menuButton.current?.focus();
  });

  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduced-motion", preferences.reducedMotion);
    if (preferences.reducedMotion) document.documentElement.setAttribute("data-reduced-motion", "true");
    document.documentElement.classList.toggle("high-contrast", preferences.highContrast);
  }, [preferences.reducedMotion, preferences.highContrast]);

  // "Written in your journal: read it" opens the drawer from the town page.
  useEffect(() => {
    const open = () => setJournalOpen(true);
    window.addEventListener("township-open-journal", open);
    return () => window.removeEventListener("township-open-journal", open);
  }, []);

  const townPage = pathname === "/" || pathname.startsWith("/town/");
  // A recording is played where it can be seen to move. A run of the town's own
  // goes on whatever page is open, so what stops it is on every one of them.
  const strip = DEMO_MODE ? townPage || pathname === "/dashboard" : pathname !== "/onboarding";
  const pages: Array<[string, string, boolean]> = [
    ["/", "Town", townPage],
    ["/map", "Map", pathname === "/map"],
    ["/dashboard", "Ledger", pathname === "/dashboard"],
    // Nothing can be put to a recording. It has the headlines that did run.
    ["/gods-view", DEMO_MODE ? "News" : "What if", pathname === "/gods-view"],
  ];

  // A tab shows only the first word or two of its title, so the page comes first.
  const page = townPage ? scen.townMeta(pathname.split("/")[2] || scen.scenario.towns[0].id).short
    : pathname === "/onboarding" ? "A new neighbor" : pages.find(([, , here]) => here)?.[1];
  useEffect(() => { document.title = page ? `${page} · Township` : "Township"; }, [page]);

  // There is a town to hear where there is a town.
  const ears = townPage ? <SoundButton /> : null;

  return (
    <div className={`shell${townPage ? " shell--town" : ""}`}>
      <a className="skip-to-content" href="#main-content" onClick={(e) => {
        e.preventDefault();
        document.getElementById("main-content")?.focus();
      }}>Skip to main content</a>

      <header className="app-header">
        <Link to="/" className="app-brand">
          <span className="app-wordmark">Township<Mark height={12} /></span>
          <span className="app-scenario" title={scen.title}>{scen.title}</span>
        </Link>
        <button
          ref={menuButton} type="button" className="header-icon-btn mobile-menu-btn" onClick={() => setMenuAt(menuOpen ? null : pathname)}
          aria-label="Menu" aria-expanded={menuOpen} aria-controls="primary-navigation"
        ><Icon name={menuOpen ? "close" : "menu"} size={20} /></button>
        <nav id="primary-navigation" aria-label="Pages" className={`nav-links${menuOpen ? " nav-links--open" : ""}`}>
          {pages.map(([to, label, here]) => (
            <Link key={to} to={to} className={`nav-link${here ? " nav-link--active" : ""}`} aria-current={here ? "page" : undefined}>{label}</Link>
          ))}
          <span className="nav-tools">
            {isOnboarded && (
              <button
                type="button" className="header-icon-btn" title="Journal" aria-label="Journal"
                aria-haspopup="dialog" aria-expanded={journalOpen} aria-controls="journal-panel" onClick={() => { setMenuAt(null); setJournalOpen(true); }}
              ><Icon name="journal" /><span className="tool-name">Journal</span></button>
            )}
            <HeaderSettings />
            <ProvenanceChip connected={connected} />
          </span>
        </nav>
      </header>

      <ResponsibleUseNotice />

      <main id="main-content" tabIndex={-1}>
        <Boundary at={pathname}>
          <Suspense fallback={<div className="route-loading" role="status"><Mark height={44} talking />Opening the page…</div>}>
            <Routes>
              <Route path="/" element={<TownPage />} />
              <Route path="/town/:townId" element={<TownPage />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/onboarding" element={<OnboardingView />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/gods-view" element={<GodsViewPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Boundary>
      </main>

      {strip && (DEMO_MODE ? <Almanac plain={!townPage}>{ears}</Almanac> : <LiveStrip>{ears}</LiveStrip>)}
      <Journal open={journalOpen} onClose={() => setJournalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ScenarioProvider>
      <UserProfileProvider>
        <WebSocketProvider>
          <AppShell />
        </WebSocketProvider>
      </UserProfileProvider>
    </ScenarioProvider>
  );
}
