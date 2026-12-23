import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The width a drawing has to fill, in CSS pixels. */
export function useWidth<T extends HTMLElement>(before: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(before);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth || before);
    const seen = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width) || before));
    seen.observe(el);
    return () => seen.disconnect();
  }, [before]);
  return [ref, width];
}
