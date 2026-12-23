/** The journal's place in the app. Its pages are fetched when it is opened. */
import { lazy, Suspense } from "react";

const Diary = lazy(() => import("./person/Diary"));

export default function Journal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <Suspense fallback={null}><Diary onClose={onClose} /></Suspense> : null;
}
