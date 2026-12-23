import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetPlayer, PLAYER_CAPABILITY_HEADER } from "./playerCapability";

describe("starting over", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks the server to forget them too, while it can still show who is asking", () => {
    const fetch = vi.fn(() => Promise.reject(new Error("no server")));
    vi.stubGlobal("fetch", fetch);
    expect(() => forgetPlayer("player one")).not.toThrow();
    const asked = fetch.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(asked.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      "DELETE /api/journal/player%20one",
      "POST /api/chat/relationships/reset",
    ]);
    expect(JSON.parse(String(asked[1][1].body))).toEqual({ user_id: "player one" });
    for (const [, init] of asked) {
      expect(init.keepalive, "the page may be gone before the answer").toBe(true);
      expect((init.headers as Record<string, string>)[PLAYER_CAPABILITY_HEADER]).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });
});
