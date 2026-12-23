/**
 * host — one game for the whole visit.
 *
 * Starting Phaser costs a graphics context, a shader compile and every sheet
 * of art uploaded again. So it is started once. Its canvas moves into
 * whichever element is showing a town, and when none is, it sleeps with the
 * town still in it: coming back from the dashboard is a wake-up, and going to
 * the next town is a change of scene.
 */
import Phaser from "phaser";
import { GAME_CONFIG } from "./config";
import { installDprScale } from "./dprScale";
import { TownScene, type TownSceneData } from "./TownScene";

interface Host {
  game: Phaser.Game;
  /** Its scenes exist. (Phaser calls itself booted well before that.) */
  ready: boolean;
  /** What the scene was last started with. */
  key: string | null;
  tenant: number;
}

let host: Host | null = null;
let tenants = 0;

/** A town that has not opened after this long has gone wrong. */
const PATIENCE_MS = 15_000;

function start(parent: HTMLElement): Host {
  const game = new Phaser.Game({ ...GAME_CONFIG, parent, scene: [] });
  game.scene.add("TownScene", TownScene, false);
  const made: Host = { game, ready: false, key: null, tenant: 0 };
  game.events.once(Phaser.Core.Events.READY, () => { made.ready = true; });
  return made;
}

export interface OpenTownOptions {
  parent: HTMLElement;
  /** Two openings with the same key are the same town: it is kept. */
  key: string;
  data: TownSceneData;
  onReady: (scene: TownScene) => void;
  onError: (reason: "failed" | "slow") => void;
}

/** Show a town in `parent`. Returns the function that leaves it. */
export function openTown({ parent, key, data, onReady, onError }: OpenTownOptions): () => void {
  let open = true;
  let undoScale: (() => void) | undefined;
  let patience = 0;
  let settle: (() => void) | undefined;
  const tenant = ++tenants;

  try {
    host ??= start(parent);
    const { game } = host;
    host.tenant = tenant;
    const scene = () => game.scene.getScene("TownScene") as TownScene;

    const enter = () => {
      if (!open || !host) return;
      if (game.canvas.parentElement !== parent) parent.appendChild(game.canvas);
      // The scale manager measures pointers against its parent.
      Object.assign(game.scale, { parent, parentIsWindow: false });
      undoScale = installDprScale(game, parent);
      game.scale.getParentBounds();
      game.scale.refresh();
      game.loop.resetDelta();
      game.loop.wake();

      const ready = () => {
        window.clearTimeout(patience);
        if (open) onReady(scene());
      };
      if (host.key === key && scene().scene.isActive()) return ready();
      host.key = key;
      const { events } = scene().sys;
      const begin = () => {
        events.once(Phaser.Scenes.Events.CREATE, ready);
        settle = () => events.off(Phaser.Scenes.Events.CREATE, ready);
        game.scene.start("TownScene", data);
      };
      settle = () => events.off(Phaser.Scenes.Events.CREATE, begin);
      patience = window.setTimeout(() => {
        if (!open || !host) return;
        host.key = null;
        onError("slow");
      }, PATIENCE_MS);
      const { status } = scene().sys.settings;
      if (status >= Phaser.Scenes.START && status <= Phaser.Scenes.CREATING) events.once(Phaser.Scenes.Events.CREATE, begin);
      else begin();
    };
    if (host.ready) enter();
    else game.events.once(Phaser.Core.Events.READY, enter);
  } catch (error) {
    console.error("[Township] The town could not be opened.", error);
    host = null;
    onError("failed");
  }

  return () => {
    open = false;
    window.clearTimeout(patience);
    settle?.();
    undoScale?.();
    // Someone else may already have moved in.
    if (!host || host.tenant !== tenant || !host.ready) return;
    host.game.loop.sleep();
    host.game.canvas.remove();
  };
}

/** Forget the town being kept, so the next opening builds it afresh. */
export function forgetTown(): void {
  if (host) host.key = null;
}

import.meta.hot?.dispose(() => {
  host?.game.destroy(true);
  host = null;
});
