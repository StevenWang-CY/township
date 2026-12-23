/**
 * Ledger — how a district made up its mind, for people who want the evidence.
 *
 * One page of an almanac, in the order a reader asks: where do things stand,
 * how did they get there, who changed and why, who moved whom, how the towns
 * differ, what everybody talked about, and who voted. Following a resident
 * turns the same page into theirs.
 */
import { memo, useCallback, useDeferredValue, useMemo, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useEngine, usePlayback } from "../../demo/DemoPlayerContext";
import type { EngineView } from "../../demo/engine";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import { beatLabel, formatDate } from "../../lib/calendar";
import Colophon from "./Colophon";
import Contents from "./Contents";
import Diary from "./Diary";
import FollowBar from "./FollowBar";
import Lineups from "./Lineups";
import { tiesOf } from "./model/lineup";
import type { Standing as StandingFacts } from "./model/prose";
import type { Thread } from "./model/stream";
import { columnName, columnWhen, type Column } from "./model/timeline";
import { PeopleProvider } from "./people";
import River from "./River";
import Standing from "./Standing";
import Talk from "./Talk";
import Towns from "./Towns";
import { useLedger, type Ledger as Facts } from "./useLedger";
import { canVote } from "./usePeople";
import Votes from "./Votes";
import "./figures.css";
import "./ledger.css";

interface LedgerProps {
  ws: WsState;
  /** The run on the page is over: the date gives way to which one it was. */
  last?: { stopped: boolean; /** Read back from its record, with nothing trimmed. */ whole: boolean };
  /** Beside the date: what can be done with this run. */
  actions?: ReactNode;
  /** In place of the evidence, while there is none. */
  unanswered?: ReactNode;
  /** Set before the colophon: the finished run's own account of itself. */
  epilogue?: ReactNode;
}

export default function Ledger({ ws, last, actions, unanswered, epilogue }: LedgerProps) {
  const { optionIds, undecidedId } = useScenario();
  const [following, follow] = useFollowing();
  const ledger = useLedger(ws);
  const { columns, now, threads, lanes, changes, counts, progress } = ledger;
  // The river keeps time with the run. What is under it may come a moment
  // later and in pieces, so nobody's change of mind costs a frame.
  const below = useDeferredValue(ledger);
  const talks = useDeferredValue(ws.conversations);
  const votes = useDeferredValue(ws.ballots);
  const onDay = useDaySeek(columns.length);
  const today: Column | undefined = columns[now];
  const total = threads.length;

  const { ballots, agentRoster } = ws;
  const counted = useMemo(() => {
    const voters = Object.values(agentRoster).filter(canVote);
    const cast: Record<string, number> = {};
    let stayed = 0;
    for (const { id } of voters) {
      if (!ballots[id]) return null;
      const { option } = ballots[id];
      if (option) cast[option] = (cast[option] ?? 0) + 1;
      else stayed++;
    }
    return voters.length === 0 ? null : { voters: voters.length, cast, stayed };
  }, [ballots, agentRoster]);
  const over = ws.finalSummary !== null;
  const facts = useMemo<StandingFacts>(() => {
    const votingDay = columns.find((c) => c.votes);
    return {
      counts, optionIds, undecidedId, total, over,
      when: !today ? "Before the first morning" : !over ? columnWhen(today) : today.day === null ? "By the end of the day" : "By the end",
      ballots: counted && { ...counted, day: votingDay?.date ? `On ${formatDate(votingDay.date, { month: "long" })}` : "By the end of the day" },
    };
  }, [columns, counts, optionIds, undecidedId, total, over, today, counted]);
  const stances = useMemo(() => stancesOf(threads), [threads]);

  const talked = ws.conversations.length > 0;
  const contents = useMemo(() => total > 0 && (
    <Contents
      tied={tiesOf(changes).length > 0} talked={talked} votes={columns.some((c) => c.votes)}
      towns={new Set(threads.map((t) => agentRoster[t.id]?.town)).size > 1}
    />
  ), [total, changes, talked, columns, threads, agentRoster]);

  return (
    <PeopleProvider roster={agentRoster} following={following} follow={follow}>
      <FollowBar stances={stances} changes={changes} />
      <Standing
        facts={facts} dateline={last ? whichRun(columns, now, last.stopped) : dateline(columns, today, ws.calendar?.beat ?? null)}
        actions={actions} contents={contents} unanswered={unanswered}
      />
      {total > 0 && (
        <>
          <div className="ledger-band">
            <River threads={threads} lanes={lanes} columns={columns} now={now} over={over} counted={counted !== null} progress={progress} changes={changes} headlines={ws.headlines} onDay={onDay} />
          </div>
          <Sections ledger={below} talks={talks} ballots={votes} over={over} counted={counted !== null} whole={last?.whole} />
        </>
      )}
      {epilogue}
      <Colophon />
    </PeopleProvider>
  );
}

const Sections = memo(function Sections({ ledger: { changes, columns, threads, lanes, now }, talks, ballots, over, counted, whole }: { ledger: Facts; talks: WsState["conversations"]; ballots: WsState["ballots"]; over: boolean; counted: boolean; whole?: boolean }) {
  const stances = useMemo(() => stancesOf(threads), [threads]);
  return (
    <>
      <Diary changes={changes} columns={columns} over={over} />
      <Lineups changes={changes} columns={columns} stances={stances} />
      <Towns threads={threads} lanes={lanes} columns={columns} now={now} counted={counted} changes={changes} />
      <Talk talks={talks} changes={changes} stances={stances} whole={whole} />
      <Votes ballots={ballots} changes={changes} columns={columns} now={now} over={over} />
    </>
  );
});

/** Where everybody stands now. */
const stancesOf = (threads: readonly Thread[]): Record<string, string> =>
  Object.fromEntries(threads.map((t) => [t.id, t.moves[t.moves.length - 1]?.to ?? t.start]));

function dateline(columns: Column[], today: Column | undefined, beat: string | null): string {
  if (!today) return "Before the first morning";
  if (today.day === null) return columnName(today);
  return [`Day ${today.ordinal} of ${columns.length}`, columnName(today), beat && !today.votes ? beatLabel(beat).toLowerCase() : null].filter(Boolean).join(" · ");
}

/** "The last campaign, March 27 to April 17" */
function whichRun(columns: Column[], now: number, stopped: boolean): string {
  const [first, end] = [columns[0], columns[now]].map((c) => (c?.date ? formatDate(c.date, { month: "long" }) : null));
  const which = first && end ? `The last campaign, ${first === end ? first : `${first} to ${end}`}` : "The last day in town";
  return stopped ? `${which}, stopped early` : which;
}

/** Who the page follows lives in the address, so a resident's own ledger can
 *  be linked to: /dashboard?who=tom-kowalski */
function useFollowing(): [string | null, (id: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const follow = useCallback((id: string | null) => {
    setParams((was) => {
      const next = new URLSearchParams(was);
      if (id) next.set("who", id);
      else next.delete("who");
      return next;
    }, { replace: true });
  }, [setParams]);
  return [params.get("who"), follow];
}

const chaptersOf = (v: EngineView) => v.chapters;
const NO_CHAPTERS: EngineView["chapters"] = [];

/** In the replay a day is a place you can go. */
function useDaySeek(days: number): ((column: number) => void) | undefined {
  const engine = useEngine();
  const chapters = usePlayback(chaptersOf, NO_CHAPTERS);
  const go = useCallback((column: number) => {
    if (!engine) return;
    // Somebody turning pages wants the page to hold still.
    engine.pause();
    // The evening of a day is the moment before the next one begins.
    engine.seekTo((chapters.length >= days ? chapters[column + 1]?.index : undefined) ?? engine.view.duration);
  }, [engine, chapters, days]);
  return engine ? go : undefined;
}
