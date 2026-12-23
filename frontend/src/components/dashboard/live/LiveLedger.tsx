/**
 * LiveLedger — the ledger of a town running for real, or of the last run that
 * ended there: the same page either way. Only a town where nothing has ever
 * happened has nothing on it but the question.
 */
import type { WsState } from "../../../hooks/useWebSocket";
import Ledger from "../Ledger";
import { AboutRun, Everybody, NothingYet, WatchLive } from "./Notes";
import Recap from "./Recap";
import { useRunInHand } from "./useRunInHand";

export default function LiveLedger({ ws: live }: { ws: WsState }) {
  const { ws, past, over, looking } = useRunInHand(live);
  const begun = live.totalRounds > 0;
  return (
    <Ledger
      ws={ws}
      last={over && (begun || past) ? { stopped: over.stopped !== null, whole: past !== null } : undefined}
      actions={live.simulationRunning ? <WatchLive /> : over && <AboutRun run={over} />}
      unanswered={<NothingYet looking={looking} />}
      epilogue={looking ? null : over ? <Recap run={over} /> : !begun && <Everybody />}
    />
  );
}
