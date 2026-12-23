/**
 * fetchJson — ask again before giving up.
 *
 * For what a page cannot open without. A phone on a train loses a request, a
 * server is still starting: worth asking a few times. "There is no such
 * thing" is believed the first time.
 */
export interface FetchJsonOptions {
  signal?: AbortSignal;
  tries?: number;
  /** One request may take this long before it is asked again. */
  patienceMs?: number;
  /** Before the second try; twice as long before the third, and so on. */
  waitMs?: number;
}

/** The server answered, and the answer was no. */
export class RefusedError extends Error {
  constructor(readonly status: number, url: string) {
    super(`${url}: HTTP ${status}`);
    this.name = "RefusedError";
  }
}

const mayChange = (status: number) => status >= 500 || status === 408 || status === 429;

async function once<T>(url: string, signal: AbortSignal | undefined, patienceMs: number): Promise<T> {
  const own = new AbortController();
  const stop = () => own.abort();
  signal?.addEventListener("abort", stop);
  const timer = setTimeout(stop, patienceMs);
  try {
    const res = await fetch(url, { signal: own.signal });
    if (!res.ok) throw new RefusedError(res.status, url);
    return await (res.json() as Promise<T>);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export async function fetchJson<T>(url: string, { signal, tries = 4, patienceMs = 20_000, waitMs = 600 }: FetchJsonOptions = {}): Promise<T> {
  for (let i = 1; ; i++) {
    signal?.throwIfAborted();
    try {
      return await once<T>(url, signal, patienceMs);
    } catch (error) {
      if (i >= tries || signal?.aborted || (error instanceof RefusedError && !mayChange(error.status))) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, waitMs * 2 ** (i - 1)));
  }
}
