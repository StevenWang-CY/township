/**
 * cast — who looks like what in the active scenario.
 *
 * One cast per scenario, shared by the canvas, the portraits and the capture
 * tools, so a resident is the same person everywhere. An authored look from
 * the scenario's `cast.json` wins; anyone else gets a stable everyday look
 * from who they are. Pure module.
 */
import { deriveLook, parseLook, type Look, type LookHints } from "./look";

export interface CastData {
  looks?: Record<string, unknown>;
  partners?: Record<string, unknown>;
}

export interface Cast {
  /** Tell the wardrobe about people before anyone draws them. */
  brief(people: Iterable<{ id: string; occupation?: string; age?: number }>): void;
  lookOf(agentId: string): Look;
  /** The second body of a persona written as a couple, if authored. */
  partnerOf(agentId: string): Look | null;
}

export function createCast(data: CastData | null | undefined): Cast {
  const hints = new Map<string, LookHints>();
  const looks = new Map<string, Look>();
  const partners = new Map<string, Look | null>();
  return {
    brief(people) {
      for (const p of people) {
        // First word wins, so nobody changes clothes halfway through.
        if (!looks.has(p.id) && !hints.has(p.id)) hints.set(p.id, { occupation: p.occupation, age: p.age });
      }
    },
    lookOf(agentId) {
      const known = looks.get(agentId);
      if (known) return known;
      const look = parseLook(data?.looks?.[agentId]) ?? deriveLook(agentId, hints.get(agentId));
      looks.set(agentId, look);
      return look;
    },
    partnerOf(agentId) {
      const known = partners.get(agentId);
      if (known !== undefined) return known;
      const look = parseLook(data?.partners?.[agentId]);
      partners.set(agentId, look);
      return look;
    },
  };
}
