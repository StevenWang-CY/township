/**
 * stage — the way into the game from the page around it.
 *
 * Everything outside that needs the engine running comes in here, and here it
 * is fetched apart (pages.ts): a town's title page is words and faces, and is
 * there to be read while the engine is still on its way.
 */
export { forgetTown, openTown } from "./host";
export { StageDriver } from "./StageDriver";
