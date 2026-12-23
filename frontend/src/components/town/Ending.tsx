/**
 * Ending — the recording is over.
 *
 * The same days went by in the other towns, with other people in them. This
 * is the way to them, each from its own beginning.
 */
import { useWs } from "../../context/WebSocketContext";
import { useScenario } from "../../hooks/useScenario";
import type { WsState } from "../../hooks/useWebSocket";
import { appUrl } from "../../lib/assetUrl";
import type { TownId } from "../../types/messages";
import { inOne } from "../dashboard/model/lines";

const hasDays = (s: WsState) => s.calendar !== null;

export default function Ending({ town, onGo }: { town: TownId; onGo: (to: TownId) => void }) {
  const scen = useScenario();
  const others = scen.scenario.towns.filter((t) => t.id !== town);
  const days = useWs(hasDays);
  return (
    <section className="ending" aria-labelledby="ending-title">
      <h2 id="ending-title" className="title title--sm">That was {scen.townMeta(town).short}.</h2>
      {others.length > 0 && (
        <>
          <p className="prose">The same {days ? "days" : "day"} went by {others.length === 1 ? "down the road" : "in other towns"}, with other people in {days ? "them" : "it"}.</p>
          <ul>
            {others.map(({ id }) => {
              const meta = scen.townMeta(id);
              return (
                <li key={id}>
                  <button type="button" onClick={() => onGo(id)}>
                    <span className="ending-view" style={meta.postcardPath ? { backgroundImage: `url("${appUrl(meta.postcardPath)}")` } : undefined} />
                    <span>
                      <strong>See it from {inOne(meta.short)}</strong>
                      {meta.tagline && <span className="where">{meta.tagline}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
