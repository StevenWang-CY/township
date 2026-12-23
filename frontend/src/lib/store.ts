/**
 * store — read one thing out of something that changes often.
 *
 * The run's state changes many times a second and most of a page does not
 * care. `useSelected` re-renders a component only when the part it asked for
 * is different, however often the rest moves.
 */
import { useCallback, useRef, useSyncExternalStore } from "react";

export interface Store<S> {
  subscribe: (fn: () => void) => () => void;
  get: () => S;
}

export type Same<T> = (a: T, b: T) => boolean;

/** Equal arrays (or plain records) of identical members. */
export function shallow<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const [ka, kb] = [Object.keys(a), Object.keys(b)];
  return ka.length === kb.length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export function useSelected<S, T>(store: Store<S>, select: (state: S) => T, same: Same<T> = Object.is): T {
  const last = useRef<{ value: T } | null>(null);
  const read = useCallback(() => {
    const value = select(store.get());
    if (last.current && same(last.current.value, value)) return last.current.value;
    last.current = { value };
    return value;
  }, [store, select, same]);
  return useSyncExternalStore(store.subscribe, read, read);
}
