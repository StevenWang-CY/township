import { useRef, useState, type KeyboardEvent } from "react";

/** One tab stop for a row of people; the arrows walk along it. Spread the
 *  result over the button at each place. */
export function useRoving(length: number) {
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const [current, setCurrent] = useState(0);
  const at = Math.min(current, Math.max(0, length - 1));
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const next = e.key === "Home" ? 0 : e.key === "End" ? length - 1 : by === undefined ? null : (at + by + length) % length;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    setCurrent(next);
    items.current[next]?.focus();
  };
  return (i: number) => ({
    ref: (el: HTMLButtonElement | null) => { items.current[i] = el; },
    tabIndex: i === at ? 0 : -1,
    onKeyDown,
  });
}
