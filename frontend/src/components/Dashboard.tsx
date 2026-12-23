/**
 * Dashboard — the ledger: how a district made up its mind.
 *
 * A recording is read as it stands. A live town adds the desk it is run from
 * and, once a run is over, the run's own account of itself.
 */
import { DEMO_MODE } from "../demo/demoMode";
import type { WsState } from "../hooks/useWebSocket";
import Ledger from "./dashboard/Ledger";
import LiveLedger from "./dashboard/live/LiveLedger";

export default function Dashboard({ ws }: { ws: WsState }) {
  return DEMO_MODE ? <Ledger ws={ws} /> : <LiveLedger ws={ws} />;
}
