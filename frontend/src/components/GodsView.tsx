/** What if — the page that began as God's View. See `dashboard/whatif/`. */
import { useMemo } from "react";
import { DEMO_MODE } from "../demo/demoMode";
import type { WsState } from "../hooks/useWebSocket";
import { useRunInHand } from "./dashboard/live/useRunInHand";
import WhatIf from "./dashboard/whatif/WhatIf";
import { useRoster } from "./town/useRoster";

/** A town of one's own can be asked, and remembers its last run as well. It can
 *  be asked before it has had one, and then only its server knows who is there. */
function Live({ ws }: { ws: WsState }) {
  const { past, looking } = useRunInHand(ws);
  const residents = useRoster();
  const roster = useMemo(() => Object.fromEntries(residents.map((a) => [a.id, a])), [residents]);
  return <WhatIf ws={ws} past={past} looking={looking} residents={roster} />;
}

export default function GodsView({ ws }: { ws: WsState }) {
  return DEMO_MODE ? <WhatIf ws={ws} /> : <Live ws={ws} />;
}
