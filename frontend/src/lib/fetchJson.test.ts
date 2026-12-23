import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RefusedError, fetchJson } from "./fetchJson";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const no = (status: number) => ({ ok: false, status, json: async () => ({}) });
let answers: Array<() => unknown>;
const ask = vi.fn(async (_url: string, init: { signal: AbortSignal }) => {
  const answer = answers.shift()?.();
  if (answer !== "silence") return answer;
  return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("late", "AbortError"))));
});

beforeEach(() => {
  vi.useFakeTimers();
  ask.mockClear();
  vi.stubGlobal("fetch", ask);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = async <T,>(p: Promise<T>) => {
  const seen = p.then((value) => ({ value }), (error: unknown) => ({ error }));
  await vi.runAllTimersAsync();
  return seen;
};

describe("fetchJson", () => {
  it("asks again after a dropped request, a server that is starting, and a silence", async () => {
    answers = [() => { throw new TypeError("offline"); }, () => no(503), () => "silence", () => ok({ towns: 4 })];
    expect(await settle(fetchJson("/x"))).toEqual({ value: { towns: 4 } });
    expect(ask).toHaveBeenCalledTimes(4);
  });

  it("believes the server when there is no such thing", async () => {
    answers = [() => no(404), () => ok(1)];
    expect(await settle(fetchJson("/x"))).toMatchObject({ error: { status: 404 } });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("gives up in the end, and at once when nobody is waiting any more", async () => {
    answers = [() => no(500), () => no(500), () => ok(1)];
    expect((await settle(fetchJson("/x", { tries: 2 })) as { error: unknown }).error).toBeInstanceOf(RefusedError);

    ask.mockClear();
    const gone = new AbortController();
    answers = [() => { gone.abort(); throw new TypeError("offline"); }, () => ok(1)];
    expect(await settle(fetchJson("/x", { signal: gone.signal }))).toHaveProperty("error");
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
