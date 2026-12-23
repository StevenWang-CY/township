/**
 * ahead — the rest of the district, fetched while one town plays.
 *
 * Going to the map should be like turning a page, and its painting is two
 * seconds away for somebody on a slow connection. So once a town has been on
 * its feet for a moment the painting, the postcards and the other pages are
 * sent for, last in line behind whatever the town itself still needs.
 */
import { useEffect, useMemo } from "react";
import { useScenario } from "../../hooks/useScenario";
import { openLedger, openMap, openNews } from "../../pages";
import { fetchPainting, postcardView, useOverworldAtlas } from "./overworld";

/** How long a town has to itself first. */
const QUIET_MS = 4000;

/** Somebody whose browser saves data is only sent what they ask for. */
const sparing = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Call it with whether the town is standing yet. */
export function useAhead(standing: boolean): void {
  const { scenario, townMeta } = useScenario();
  const towns = useMemo(() => scenario.towns.map((t) => t.id), [scenario]);
  const status = useOverworldAtlas(scenario.id, towns);
  const atlas = status.state === "ready" ? status.atlas : null;
  useEffect(() => {
    if (!standing || !atlas || sparing()) return;
    const timer = window.setTimeout(() => {
      fetchPainting(atlas.image2xUrl ?? atlas.imageUrl);
      for (const id of towns) {
        const view = postcardView(townMeta(id));
        if (view) fetchPainting(view.src2x);
      }
      // A page that cannot be had now says so itself when it is opened.
      for (const open of [openMap, openLedger, openNews]) open().catch(() => {});
    }, QUIET_MS);
    return () => window.clearTimeout(timer);
  }, [standing, atlas, towns, townMeta]);
}
