/**
 * TownView — the town, and the page beside it.
 *
 * On the left (above, on a phone) is the living picture, with every word of
 * it set on top in real type. On the right is the page: where and when we
 * are, what has happened so far, who lives here. The page reads the same
 * record the picture acts out, so either one alone tells the whole story.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useUserProfile } from "../context/UserProfileContext";
import { useFeed, useWs } from "../context/WebSocketContext";
import { useEngine, usePlayback } from "../demo/DemoPlayerContext";
import { DEMO_MODE } from "../demo/demoMode";
import type { EngineView } from "../demo/engine";
import { markOpened, openingDue } from "../demo/opening";
import type { TalkHeard } from "../game/TownScene";
import { useLayerStack } from "../hooks/useLayerStack";
import { useRelationships } from "../hooks/useRelationships";
import { useScenario } from "../hooks/useScenario";
import type { WsState } from "../hooks/useWebSocket";
import { useIsPhone, useMediaQuery } from "../lib/breakpoints";
import { cameToAVote, resultsFromElection, resultsFromRun } from "../lib/election";
import { isInteractiveTarget } from "../lib/interactiveTarget";
import { lastCauseOf } from "../lib/selectors";
import { useSound } from "../lib/sound/useSound";
import { shallow } from "../lib/store";
import { castOf } from "../lib/story/narrate";
import { list, placePhrase } from "../lib/story/words";
import { peopleHere, threadsOf, townsfolk } from "../lib/townState";
import type { AgentState, TownId } from "../types/messages";
import BottomSheet from "./BottomSheet";
import ChatPanel from "./ChatPanel";
import DebugOverlay from "./DebugOverlay";
import LandmarkCard from "./LandmarkCard";
import ResultsOverlay from "./ResultsOverlay";
import TownSwitcher from "./TownSwitcher";
import Tutorial from "./Tutorial";
import { useAhead } from "./atlas/ahead";
import TownTravel from "./atlas/TownTravel";
import PersonPage from "./person/PersonPage";
import { useNames } from "./person/usePerson";
import Cast from "./town/Cast";
import Narrator from "./town/Narrator";
import ResidentsList from "./town/ResidentsList";
import Ending from "./town/Ending";
import StageTools from "./town/StageTools";
import StageWords from "./town/StageWords";
import Story from "./town/Story";
import TitlePage from "./town/TitlePage";
import Today from "./town/Today";
import TownMast from "./town/TownMast";
import Votes from "./town/Votes";
import WalkUp from "./town/WalkUp";
import { Telling, linesHeard, onStage, toldFromStory, type Told } from "./town/telling";
import { useResidentChat } from "./town/useResidentChat";
import { useRoster } from "./town/useRoster";
import { useTownStage } from "./town/useTownStage";

/* ── What the page reads ──────────────────────────────────── */

const storyOf = (v: EngineView) => v.story;
const endedOf = (v: EngineView) => v.ended;
/** The step on stage, the event we are at, and how much of a talk was heard. */
const momentOf = (v: EngineView) => {
  const p = v.placed;
  return {
    index: p?.index ?? -1,
    started: v.time > 0 || v.playing,
    heard: p?.step.kind === "talk" ? linesHeard(p.step, v.time - p.start) : 0,
    landed: p?.step.kind === "turn" ? v.position > p.step.at : true,
  };
};
const AT_START = { index: -1, started: false, heard: 0, landed: true };
const rosterOf = (s: WsState) => s.agentRoster;
const cursorOf = (s: WsState) => s.eventCursor;
const dayOfState = (s: WsState) => s.calendar?.day ?? null;
/** What people voted for. A run that ended before its vote has nothing to announce. */
const outcomeOf = (s: WsState) => ({ summary: s.finalSummary && cameToAVote(s.finalSummary) ? s.finalSummary : null, result: s.electionResult, ballots: s.ballots });

type Tab = "story" | "residents" | "today";
const TABS: ReadonlyArray<[Tab, string]> = [["story", "Story"], ["residents", "Residents"], ["today", "Today"]];

export default function TownView() {
  const { townId } = useParams<{ townId: string }>();
  const scen = useScenario();
  const town: TownId = townId ?? scen.scenario.towns[0].id;
  const meta = scen.townMeta(town);
  const phone = useIsPhone();
  const touch = useMediaQuery("(pointer: coarse)");
  const feed = useFeed();
  const engine = useEngine();
  const { profile, isOnboarded } = useUserProfile();
  const { on: hearing, enable: enableSound } = useSound();
  const { trustFor } = useRelationships(profile?.playerId);

  /* ── The stage ──────────────────────────────────────────── */

  const canvas = useRef<HTMLDivElement>(null);
  const roster = useRoster();
  const { scene, error, retry } = useTownStage(canvas, town, roster);
  useEffect(() => { void engine?.setTown(town); }, [engine, town]);
  useAhead(scene !== null);

  // A player lives in one town and is a guest nowhere else. The hosted
  // replay has no player at all.
  const playerHere = !DEMO_MODE && isOnboarded && profile?.town === town;
  useEffect(() => { if (scene && playerHere && profile) scene.addPlayer(profile); }, [scene, playerHere, profile]);

  // Going to the next town is a journey, not a tab.
  const navigate = useNavigate();
  // From the map, the town opens out of its own corner of the painting.
  const { state: cameFrom } = useLocation() as { state: { from?: string } | null };
  const [trip, setTrip] = useState<{ from: TownId | null; to: TownId; fromTheStart?: boolean } | null>(() => (cameFrom?.from === "map" ? { from: null, to: town } : null));
  const travel = useCallback((to: TownId) => setTrip({ from: town, to }), [town]);
  /** Once the story is over here: the same days, in another town. */
  const travelBack = useCallback((to: TownId) => setTrip({ from: town, to, fromTheStart: true }), [town]);

  /* ── Who is here ────────────────────────────────────────── */

  const people = useWs(useCallback((s: WsState) => townsfolk(s, town, roster), [town, roster]), shallow);
  const visitors = useWs(useCallback((s: WsState) => peopleHere(s, town).filter((a) => a.town !== town), [town]), shallow);
  const everyone = useWs(rosterOf);
  const known = useMemo(() => (Object.keys(everyone).length > 0 ? everyone : Object.fromEntries(roster.map((a) => [a.id, a]))), [everyone, roster]);
  const names = useNames(known);
  const shortName = useCallback((id: string, name: string) => names(id, name).short, [names]);
  const lookup = useCallback((id: string): AgentState | undefined => feed.state.agents[id] ?? known[id], [feed, known]);

  /* ── What has happened ──────────────────────────────────── */

  const story = usePlayback(storyOf, null);
  const { index, started, heard, landed } = usePlayback(momentOf, AT_START, shallow);
  const ended = usePlayback(endedOf, false);
  const cursor = useWs(cursorOf);
  const day = useWs(dayOfState);
  const cut = story?.town === town ? story : null;
  const scenes = useMemo(() => (cut ? toldFromStory(cut) : null), [cut]);
  const telling = useMemo(() => new Telling({
    town, name: meta.name, undecidedId: scen.undecidedId,
    cast: castOf({ roster: Object.values(known), options: scen.optionIds.map((id) => ({ id, label: scen.optionLabel(id) })), undecidedId: scen.undecidedId }),
    known: (id) => known[id]?.tier !== "neighbor",
    filedAs: (id) => known[id]?.name,
    issue: scen.issueLabel,
  }), [town, meta.name, scen, known]);
  const told = useMemo<Told[]>(() => {
    if (scenes) return scenes.filter((t) => (t.index ?? 0) <= index);
    return cursor > 0 ? telling.read(feed.state) : [];
  }, [scenes, index, cursor, feed, telling]);
  const [talk, setTalk] = useState<TalkHeard | null>(null);
  const live = useMemo(() => (scenes ? null : onStage(told, talk)), [scenes, told, talk]);
  const current = scenes ? told.find((t) => t.index === index)?.key ?? null : live?.on ? live.key : null;
  const dayOf = useCallback((d: number | null) => {
    const card = cut?.steps.find((s) => s.kind === "card" && s.day === d);
    const info = cut?.days.find((x) => x.day === d);
    return { date: info?.date ?? feed.state.runPlan.find((r) => r.day === d)?.date ?? null, title: info?.title ?? null, line: card?.kind === "card" ? card.line ?? null : null };
  }, [cut, feed]);
  const optionAt = useCallback((agentId: string, at: number) => {
    const history = feed.state.opinionHistory[agentId] ?? [];
    const last = [...history].reverse().find((p) => p.eventCursor <= at);
    return last?.candidate ?? history[0]?.from ?? known[agentId]?.opinion?.candidate ?? null;
  }, [feed, known]);

  /* ── The page beside the picture ────────────────────────── */

  const [tab, setTab] = useState<Tab>("story");
  const [pageOpen, setPageOpen] = useState(true);
  const [personId, setPersonId] = useState<string | null>(null);
  const [following, setFollowing] = useState<string | null>(null);
  const chat = useResidentChat(scene, town, lookup, trustFor);
  const person = personId ? people.find((a) => a.id === personId) ?? visitors.find((a) => a.id === personId) ?? known[personId] ?? null : null;

  const openPerson = useCallback((agentId: string) => {
    setPersonId(agentId);
    setPageOpen(true);
    if (!playerHere) scene?.focusAgent(agentId);
  }, [scene, playerHere]);
  const closePerson = useCallback(() => {
    setPersonId(null);
    setFollowing(null);
    scene?.followStory();
  }, [scene]);
  useLayerStack(person !== null && chat.agent === null, closePerson);
  useEffect(() => { scene?.setSelectedAgent(chat.agent?.id ?? personId); }, [scene, personId, chat.agent]);
  // Another town: whoever's page was open stays behind.
  const [pageTown, setPageTown] = useState(town);
  if (pageTown !== town) {
    setPageTown(town);
    setPersonId(null);
    setFollowing(null);
  }
  const follow = useCallback((on: boolean) => {
    setFollowing(on ? personId : null);
    if (on && personId) scene?.focusAgent(personId);
    else scene?.followStory();
  }, [scene, personId]);

  /* ── What the stage tells us ────────────────────────────── */

  const [place, setPlace] = useState<{ name: string; open: boolean } | null>(null);
  const [offer, setOffer] = useState<string[] | null>(null);
  const [debug, setDebug] = useState(false);
  const handlers = useRef({ openPerson, begin: chat.begin });
  useEffect(() => { handlers.current = { openPerson, begin: chat.begin }; });
  useEffect(() => {
    if (!scene) return;
    const on: Record<string, (arg: never) => void> = {
      "agent-clicked": (id: string) => handlers.current.openPerson(id),
      "player-interact": (id: string) => handlers.current.begin(id, { here: true }),
      "proximity-landmark": (name: string | null) => setPlace(name ? { name, open: false } : null),
      "player-visit": (name: string) => setPlace({ name, open: true }),
      "talk-offer": (talk: { people: string[] } | null) => setOffer(talk?.people ?? null),
      "talk-heard": (heard: TalkHeard) => setTalk(heard),
    };
    for (const [event, fn] of Object.entries(on)) scene.events.on(event, fn);
    // Somewhere else now: whatever was being said there, nobody is saying here.
    const deaf = feed.onJump(() => setTalk(null));
    return () => {
      deaf();
      for (const [event, fn] of Object.entries(on)) scene.events.off(event, fn);
    };
  }, [scene, feed]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (isInteractiveTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "`" || e.key === "~") setDebug((d) => !d);
      else if (e.key === "f" || e.key === "F") setPageOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useLayerStack(Boolean(place?.open), () => setPlace(null));

  /* ── The opening, and the end ───────────────────────────── */

  const [opening, setOpening] = useState(() => DEMO_MODE && openingDue(scen.scenario.id));
  const begin = useCallback((withSound: boolean) => {
    setOpening(false);
    if (withSound) enableSound();
    engine?.play();
  }, [engine, enableSound]);
  // Playing it from anywhere else turns the page too.
  if (opening && started) setOpening(false);
  useEffect(() => { if (DEMO_MODE && !opening) markOpened(scen.scenario.id); }, [opening, scen.scenario.id]);
  useEffect(() => {
    if (!scene || !opening) return;
    scene.setCover(true);
    return () => scene.setCover(false);
  }, [scene, opening]);

  const { summary, result, ballots } = useWs(outcomeOf, shallow);
  // A count that was in before we came is on the page, and not in our way.
  const [resultsSeen, setResultsSeen] = useState(() => !engine && Boolean(feed.state.finalSummary || feed.state.electionResult));
  if (resultsSeen && !summary && !result) setResultsSeen(false);
  useEffect(() => (engine ? undefined : feed.onJump(() => { if (feed.state.finalSummary || feed.state.electionResult) setResultsSeen(true); })), [engine, feed]);
  // People first: the numbers wait until the last of them has spoken.
  const counting = scenes ? told.some((t) => t.scene.kind === "count" && (t.index ?? 0) < index) : true;
  const results = useMemo(() => {
    if (!counting) return null;
    const { events } = feed.state;
    if (summary?.election) return resultsFromRun(summary, events, scen.undecidedId);
    if (result) return resultsFromElection(result, events, scen.undecidedId, scen.scenario.towns.map((t) => t.id));
    return summary ? resultsFromRun(summary, events, scen.undecidedId) : null;
  }, [counting, summary, result, feed, scen]);

  // The last edition is out: the story waits while it is read, and the town
  // goes on with its night.
  const edition = results && !resultsSeen && !chat.agent ? results : null;
  useEffect(() => {
    if (!engine || !edition) return;
    engine.hold(true);
    return () => engine.hold(false);
  }, [engine, edition]);

  /* ── Who moved whom, laid over the town ─────────────────── */

  const [threads, setThreads] = useState(false);
  const woven = threads && tab === "today" && (phone || pageOpen) && !person;
  if (threads && !woven) setThreads(false);
  useEffect(() => {
    if (!scene || !woven) return;
    // The moment they belong to stands still while they are looked at, and
    // going on, or somewhere else, puts them away.
    engine?.pause();
    scene.showThreads(threadsOf(feed.state, scen.optionColor, scen.undecidedId), { hold: true });
    const away = () => setThreads(false);
    const offs = [feed.onJump(away), engine?.subscribe(() => { if (engine.view.playing) away(); })];
    return () => {
      for (const off of offs) off?.();
      scene.hideThreads();
      scene.followStory();
    };
  }, [scene, woven, engine, feed, scen]);

  /* ── The camera keeps clear of what is laid over it ─────── */

  const [sheet, setSheet] = useState(0);
  const floor = phone ? sheet : 0;
  useEffect(() => { scene?.setViewInsets({ top: 0, right: 0, left: 0, bottom: floor + (phone ? 24 : 64) }); }, [scene, floor, phone]);

  const away = useCallback((a: AgentState) => {
    const here = feed.state.agentTowns[a.id] ?? a.town;
    return here !== town ? `In ${scen.townMeta(here).short} for now` : undefined;
    // `cursor` is when this can change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, town, scen, cursor]);
  const cause = useCallback((a: AgentState) => lastCauseOf(feed.state, a.id, scen.undecidedId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feed, scen.undecidedId, cursor]);

  const goTo = useMemo(() => (engine ? (t: Told) => {
    if (t.index !== undefined) engine.seekToStep(t.index);
    else engine.seekTo(t.scene.from);
    engine.play();
    setPersonId(null);
    scene?.followStory();
  } : undefined), [engine, scene]);

  const page = (
    <>
      <TownMast name={meta.short}>{!(phone && person) && <TownSwitcher key={town} current={town} onGo={travel} />}</TownMast>
      {person ? (
        <div className="page-body">
          <PersonOf
            agent={person} people={known} story={cut} following={following === person.id} onFollow={playerHere ? undefined : follow}
            onGoTo={engine ? (at) => { engine.seekTo(at); engine.play(); } : undefined}
            onTalk={DEMO_MODE ? undefined : () => chat.begin(person.id)} onOpenPerson={openPerson} onClose={closePerson}
          />
        </div>
      ) : (
        <>
          <Tabs tab={tab} onTab={setTab} residents={people.length} />
          <div className="page-body" role="tabpanel" id={`page-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0}>
            {tab === "story" && (
              <Story
                told={told} current={current} telling={live?.key} heard={scenes ? heard : talk?.lines ?? 0} landed={landed} day={day} dayOf={dayOf} names={names} optionAt={optionAt}
                onGoTo={goTo} onOpenPerson={openPerson}
                votes={<Votes people={people} ballots={ballots} nameOf={(a) => names(a.id, a.name).full} size={28} />}
                empty={<>
                  <p className="prose prose--told">{!DEMO_MODE ? `Nothing has happened yet.${cursor > 0 ? "" : " Start the day, and the town will get talking."}`
                    : cut?.premise ?? "Press play, and the town’s day begins."}</p>
                  <Cast leads={cut?.leads} people={people} names={names} onOpenPerson={openPerson} />
                </>}
                ending={ended ? <>{!edition && <Ending town={town} onGo={travelBack} />}</> : undefined}
              />
            )}
            {tab === "residents" && (
              <ResidentsList
                town={meta.short} people={people} noteFor={away} causeFor={cause} profile={profile}
                onOpen={openPerson}
                lead={DEMO_MODE ? undefined : isOnboarded
                  ? playerHere && profile && <p className="you-here">You are out in the street, as <strong>{profile.name}</strong>.</p>
                  : <Link className="btn btn--primary you-here" to={`/onboarding?town=${town}`}>Move to {meta.short}</Link>}
              />
            )}
            {tab === "today" && <Today town={town} people={people} names={names} onOpenPerson={openPerson} threads={threads} onThreads={scene && !playerHere ? setThreads : undefined} />}
          </div>
        </>
      )}
    </>
  );

  return (
    <div className="town" data-page={phone || (pageOpen && !opening) ? "open" : "shut"}>
      <section className="stage town-canvas-wrapper" aria-label={`${meta.short}, seen from above`} aria-busy={!scene && !error}>
        <div ref={canvas} className="stage-canvas" />
        {!scene && !error && <div className="stage-cover" role="status"><p>{opening || trip ? "" : `On the way to ${meta.short}…`}</p></div>}
        {error && (
          <div className="stage-cover" role="alert">
            <p className="title title--sm">{error === "failed" ? `${meta.short} could not be drawn on this device.` : `${meta.short} is taking longer than it should.`}</p>
            <p>Everything on the page still works.</p>
            <button type="button" className="btn btn--primary" onClick={retry}>Try again</button>
          </div>
        )}
        {scene && <StageWords scene={scene} shortName={shortName} floor={floor + 64} />}
        {/* What it would say now stands in the edition, which lies over it. */}
        {!edition && <div className="stage-foot" style={{ bottom: floor }}><Narrator scene={scene} /></div>}
        {scene && playerHere && !chat.agent && <WalkUp scene={scene} lookup={lookup} onTalk={(id) => chat.begin(id, { here: true })} />}
        {!opening && <StageTools scene={scene} pageOpen={phone ? null : pageOpen} onPage={() => setPageOpen((o) => !o)} following={following ? names(following).short : null} />}

        {/* One slip of paper at a time, the most particular first. */}
        {chat.agent ? null : chat.toast ? (
          <div className="stage-slip sheet" role="status">
            {chat.toast === "journal" ? (
              <>
                <span>Written in your journal</span>
                <button type="button" className="btn" onClick={() => { chat.dismissToast(); window.dispatchEvent(new CustomEvent("township-open-journal")); }}>Read it</button>
              </>
            ) : <span>{!playerHere || touch ? "Tap on anyone to meet them." : "Walk up to somebody and press E, or click on anyone."}</span>}
          </div>
        ) : place && !place.open ? (
          touch
            ? <div className="stage-slip stage-slip--button"><button type="button" className="btn" onClick={() => setPlace({ ...place, open: true })}>See who is {placePhrase(place.name)}</button></div>
            : <p className="stage-slip sheet">Press <kbd>E</kbd> to see who is {placePhrase(place.name)}.</p>
        ) : offer && playerHere ? (
          <div className="stage-slip sheet" role="status">
            <span>{list(offer.map((id) => names(id).short))} are talking.</span>
            <button type="button" className="btn" onClick={() => scene?.borrowConversationSpotlight()}>Watch</button>
          </div>
        ) : null}
        {place?.open && <PlaceCard name={place.name} town={town} scene={scene} lookup={lookup} onClose={() => setPlace(null)} onTalk={(id) => { setPlace(null); chat.begin(id); }} />}
        {scene && playerHere && !chat.agent && <Tutorial scene={scene} />}
        {opening && <TitlePage town={town} names={names} standing={scene !== null} soundOffered={!hearing} onBegin={begin} />}
        {edition && <ResultsOverlay results={edition} townId={town} people={people} onDismiss={() => setResultsSeen(true)} />}
        {debug && <Debug scene={scene} />}
        {trip && (
          <TownTravel
            key={trip.to} from={trip.from} to={trip.to} ready={scene !== null && town === trip.to}
            onCovered={() => {
              if (trip.fromTheStart) engine?.seekTo(0);
              if (trip.to !== town) navigate(`/town/${trip.to}`);
            }}
            onDone={() => {
              setTrip(null);
              if (trip.fromTheStart) engine?.play();
            }}
          />
        )}
      </section>

      {/* The cover has the whole width; the page beside the town comes with the story. */}
      {opening ? null : phone
        ? (
          <BottomSheet label={`${meta.short}, in words`} className="town-sheet" onHeight={setSheet} raiseFor={person ? person.id : ended && !edition ? "ending" : null}>
            {page}
          </BottomSheet>
        )
        : <aside className="page" aria-label={`${meta.short}, in words`} hidden={!pageOpen}>{page}</aside>}

      {chat.agent && <ChatOf agent={chat.agent} people={known} onClose={chat.close} onTranscriptChange={chat.onTranscript} playerPresent={playerHere} />}
    </div>
  );
}

/* ── Parts that need a bit more of the state ──────────────── */

/** A person's page follows them live; nothing else on this page has to. */
function PersonOf({ agent, ...props }: Omit<React.ComponentProps<typeof PersonPage>, "ws">) {
  const ws = useWs(useCallback((s: WsState) => ({
    events: s.events, eventCursor: s.eventCursor, eventHistoryStart: s.eventHistoryStart, opinionHistory: s.opinionHistory,
    agentTowns: s.agentTowns, agentPositions: s.agentPositions, worldClock: s.worldClock, calendar: s.calendar, runPlan: s.runPlan,
  }), []), shallow);
  // A recording made before runs knew who could vote is told by its index.
  const outside = usePlayback(useCallback((v: EngineView) => v.cannotVote.includes(agent.id), [agent.id]), false);
  const who = useMemo(() => (outside ? { ...agent, can_vote: false } : agent), [agent, outside]);
  return <PersonPage ws={ws} agent={who} {...props} />;
}

/** What talking to somebody needs to know about them, and the hour it is. */
function ChatOf(props: Omit<React.ComponentProps<typeof ChatPanel>, "history" | "hour">) {
  const { id } = props.agent;
  const { history, hour } = useWs(useCallback((s: WsState) => ({ history: s.opinionHistory[id], hour: s.worldClock.hour }), [id]), shallow);
  return <ChatPanel history={history} hour={hour} {...props} />;
}

function PlaceCard({ name, town, scene, lookup, onClose, onTalk }: {
  name: string; town: string; scene: { getResidentsAtLandmark(name: string): string[] } | null;
  lookup: (id: string) => AgentState | undefined; onClose: () => void; onTalk: (id: string) => void;
}) {
  const lines = useWs(useCallback((s: WsState) => s.events
    .filter((e) => e.type === "agent_speech" && e.town === town && e.location === name).slice(-8), [town, name]), shallow);
  const here = scene?.getResidentsAtLandmark(name) ?? [];
  return (
    <LandmarkCard
      name={name} onClose={onClose} onTalk={onTalk}
      residents={here.map(lookup).filter((a): a is AgentState => Boolean(a))}
      lines={lines.flatMap((e) => (e.type === "agent_speech" ? [e] : []))}
    />
  );
}

const debugOf = (s: WsState) => s;
function Debug({ scene }: { scene: ReturnType<typeof useTownStage>["scene"] }) {
  const ws = useWs(debugOf);
  const player = () => { const p = scene?.getPlayerSprite(); return p ? { x: p.x, y: p.y } : null; };
  const closest = () => {
    const p = player();
    const near = p && scene?.getNearbyAgent(p.x, p.y, 9999);
    return p && near ? { id: near.agentId, distance: Math.hypot(near.sprite.x - p.x, near.sprite.y - p.y) } : null;
  };
  return <DebugOverlay events={ws.events} worldClock={ws.worldClock} weather={ws.weather} getPlayer={player} getClosestAgent={closest} />;
}

function Tabs({ tab, onTab, residents }: { tab: Tab; onTab: (tab: Tab) => void; residents: number }) {
  const move = (e: KeyboardEvent) => {
    const at = TABS.findIndex(([id]) => id === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const [next] = TABS[(to + TABS.length) % TABS.length];
    onTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <div className="page-tabs" role="tablist" aria-label="What to read">
      {TABS.map(([id, label]) => (
        <button
          key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`page-${id}`} aria-label={label}
          tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)} onKeyDown={move}
        >
          {label}{id === "residents" && residents > 0 && <span className="num" aria-hidden="true">{residents}</span>}
        </button>
      ))}
    </div>
  );
}
