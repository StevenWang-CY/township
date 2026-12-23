/**
 * useDialogFocus — the keyboard goes in with you, stays, and comes back out.
 *
 * Focus moves to `first`, or to the dialog itself unless something in it has
 * already taken it. Tab goes round inside, even after the control under the
 * focus has been disabled, and whatever opened the dialog has the focus again
 * when it closes. Escape belongs to `useLayerStack`, which knows which layer
 * is on top.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const STOPS = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])';

export function useDialogFocus(open: boolean, dialog: RefObject<HTMLElement | null>, first?: RefObject<HTMLElement | null>) {
  const opener = useRef<HTMLElement | null>(null);
  // Before anything inside can take the focus, note who had it.
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (first?.current) first.current.focus({ preventScroll: true });
    else if (!dialog.current?.contains(document.activeElement)) dialog.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      const box = dialog.current;
      if (event.key !== "Tab" || !box) return;
      const stops = [...box.querySelectorAll<HTMLElement>(STOPS)].filter((el) => el.tabIndex >= 0 && el.checkVisibility());
      if (stops.length === 0) return event.preventDefault();
      const at = document.activeElement;
      const outside = !box.contains(at) || at === box;
      const to = event.shiftKey ? (outside || at === stops[0] ? stops[stops.length - 1] : null)
        : outside || at === stops[stops.length - 1] ? stops[0] : null;
      if (!to) return;
      event.preventDefault();
      to.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, [open, dialog, first]);
}
