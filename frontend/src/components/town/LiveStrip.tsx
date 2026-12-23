/**
 * LiveStrip — the strip under a town that is running for real.
 *
 * Waiting, it offers to start the day, or a campaign. Running, it says how far
 * along it is. A campaign gets its own transport: pause, pace, on to the next
 * morning, stop.
 */
import { useWs } from "../../context/WebSocketContext";
import { useScenario } from "../../hooks/useScenario";
import { useSimulation } from "../../hooks/useSimulation";
import { useIsPhone } from "../../lib/breakpoints";
import { stoppedReasonText } from "../../lib/calendar";
import { cameToAVote } from "../../lib/election";
import type { WsState } from "../../hooks/useWebSocket";
import { shallow } from "../../lib/store";
import type { ReactNode } from "react";
import { useFinishedRun } from "../dashboard/live/useFinishedRun";
import LiveTransport, { StopHere, transportVisible } from "../LiveTransport";
import PlanSheet, { goOnWith } from "./PlanSheet";

const runOf = (s: WsState) => ({
  running: s.simulationRunning, connected: s.connected, calendar: s.calendar, round: s.currentRound, rounds: s.totalRounds,
  ended: s.finalSummary !== null, voted: s.finalSummary !== null && cameToAVote(s.finalSummary),
});

export default function LiveStrip({ children }: { children?: ReactNode }) {
  const run = useWs(runOf, shallow);
  const scen = useScenario();
  const phone = useIsPhone();
  // A paused campaign still runs; when it stops, its last status is read once.
  const sim = useSimulation({ poll: run.running });
  const last = useFinishedRun(scen.scenario.id, run.running);
  const canCampaign = Boolean(scen.scenario.campaign) && (scen.scenario.presets ?? []).includes("campaign");
  const unfinished = last?.preset === "campaign" && last.stopped ? last : null;
  const provider = sim.status?.usage?.provider;
  const stopped = run.ended ? stoppedReasonText(sim.status?.stopped_reason, run.calendar?.dayIndex) : null;

  if (transportVisible(sim.status)) {
    return (
      <LiveTransport
        status={sim.status} calendar={run.calendar} busy={sim.transportBusy} error={sim.transportError}
        onPause={sim.pause} onResume={sim.resume} onSpeed={sim.setSpeed} onSkipDay={sim.skipDay} onStop={sim.stop}
      >{children}</LiveTransport>
    );
  }
  const share = run.rounds > 0 ? Math.min(1, (run.round + 1) / run.rounds) : 0;
  return (
    <div className="almanac almanac--live" role="group" aria-label="The day">
      {run.running ? (
        <>
          <span className="live-track" aria-hidden="true"><span style={{ width: `${Math.round(share * 100)}%` }} /></span>
          <p className="live-line">{run.rounds === 0 ? "People are waking up." : run.round + 1 < run.rounds ? "The day is going by." : "The last hour of the day."}</p>
          <StopHere busy={sim.transportBusy} onStop={sim.stop} />
        </>
      ) : (
        <>
          {/* On a phone the page says so already, and there is room for the buttons or for it. */}
          {(!phone || !run.connected) && (
            <p className="live-line">
              {!run.connected ? `The town’s server is not answering.${phone ? "" : " This page keeps trying."}`
                : stopped ?? (run.voted ? "The town has decided." : run.ended ? "It ended before the vote." : "The town is waiting for its day to begin.")}
            </p>
          )}
          <div className="almanac-tail">
            <button type="button" className="btn btn--primary" disabled={!run.connected || sim.loading} onClick={() => void sim.startSimulation({ preset: "quick" })}>
              {sim.loading ? "Starting…" : run.ended ? "Start another day" : "Start the day"}
            </button>
            {canCampaign && run.connected && <PlanSheet provider={provider} busy={sim.loading} unfinished={unfinished} onStart={sim.startSimulation} />}
            {unfinished && !phone && (
              <button type="button" className="btn btn--quiet" disabled={!run.connected || sim.loading} onClick={() => void sim.startSimulation({ preset: "campaign", resume: unfinished.id })}>{goOnWith(unfinished)}</button>
            )}
          </div>
        </>
      )}
      {children}
      {sim.error && <p className="live-error" role="alert">{sim.error}</p>}
    </div>
  );
}
