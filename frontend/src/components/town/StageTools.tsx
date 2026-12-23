/** The few controls that belong to the picture itself. */
import { useCallback, useSyncExternalStore } from "react";
import type { TownScene } from "../../game/TownScene";
import Icon from "../Icon";

export default function StageTools({ scene, pageOpen, onPage, following }: {
  scene: TownScene | null;
  /** The page beside the picture; null where it cannot be put away. */
  pageOpen: boolean | null;
  onPage: () => void;
  /** Name of whoever the camera is keeping to. */
  following: string | null;
}) {
  const mode = useSyncExternalStore(
    useCallback((changed: () => void) => {
      scene?.events.on("camera-mode", changed);
      return () => { scene?.events?.off("camera-mode", changed); };
    }, [scene]),
    () => scene?.rig?.mode ?? "story",
  );
  const ready = scene !== null;
  // A key press lands at once; a click glides.
  const zoom = (dir: 1 | -1) => (e: React.MouseEvent) => scene?.zoomCamera(dir, e.detail === 0);
  return (
    <div className="stage-tools">
      {ready && mode === "free" && !following && (
        <button type="button" className="btn follow-story" onClick={() => scene?.followStory()}>
          <Icon name="frame" size={14} /> Follow the story
        </button>
      )}
      <div className="stage-zoom" role="group" aria-label="Town camera">
        <button type="button" disabled={!ready} onClick={zoom(1)} aria-label="Zoom in" title="Zoom in"><Icon name="plus" size={16} /></button>
        <button type="button" disabled={!ready} onClick={zoom(-1)} aria-label="Zoom out" title="Zoom out"><Icon name="minus" size={16} /></button>
        <button type="button" disabled={!ready} onClick={(e) => scene?.resetCamera(e.detail === 0)} aria-label="The whole town" title="The whole town"><Icon name="frame" size={16} /></button>
        {pageOpen !== null && (
          <button type="button" onClick={onPage} aria-label={pageOpen ? "Hide the page" : "Show the page"} title={pageOpen ? "Hide the page" : "Show the page"}><Icon name="page" size={16} /></button>
        )}
      </div>
    </div>
  );
}
