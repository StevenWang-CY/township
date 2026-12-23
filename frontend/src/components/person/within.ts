/** Requests that end with what they were for, or when a minute is up. */

export const PATIENCE_MS = 60_000;

export interface Patience {
  signal: AbortSignal;
  /** The minute ran out, as opposed to the conversation ending. */
  late: () => boolean;
  over: () => void;
}

export function within(life: AbortSignal, ms = PATIENCE_MS): Patience {
  const mine = new AbortController();
  let late = false;
  const end = () => mine.abort();
  if (life.aborted) end();
  else life.addEventListener("abort", end, { once: true });
  const timer = window.setTimeout(() => { late = true; end(); }, ms);
  return {
    signal: mine.signal,
    late: () => late,
    over: () => {
      window.clearTimeout(timer);
      life.removeEventListener("abort", end);
    },
  };
}

/** Wait, unless what we are waiting for is over: then it throws. */
export function pause(ms: number, life: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (life.aborted) return reject(life.reason);
    const timer = window.setTimeout(() => {
      life.removeEventListener("abort", stop);
      resolve();
    }, ms);
    const stop = () => { window.clearTimeout(timer); reject(life.reason); };
    life.addEventListener("abort", stop, { once: true });
  });
}
