/**
 * pages — the pages, each in a file of its own.
 *
 * The game engine is most of what there is to download, and only the town
 * needs it, so it has a file to itself that the town's page does not wait for.
 * The others are fetched when they are opened, or a little before: while a
 * town plays they are brought in behind it (atlas/ahead.ts).
 */
export const openStage = () => import("./game/stage");
export const openTown = () => {
  // Both at once. If the stage cannot be had, whoever needs it says so.
  openStage().catch(() => {});
  return import("./components/TownView");
};
export const openWelcome = () => import("./components/OnboardingView");
export const openMap = () => import("./components/DistrictMap");
export const openLedger = () => import("./components/Dashboard");
export const openNews = () => import("./components/GodsView");
