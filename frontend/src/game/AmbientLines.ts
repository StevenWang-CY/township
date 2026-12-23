/**
 * Pre-baked encounter conversation lines.
 *
 * Used by TownScene when two routine-driven agents end up at the same
 * landmark. Each (concern -> line pair) is a 2-line exchange; the first
 * speaker fires the question, the second responds. Falls back to the
 * generic pool if nothing matches.
 *
 * No LLM calls — this is purely flavor.
 */

export interface ExchangeLines {
  /** Speaker A says this first. */
  a: string;
  /** Speaker B replies. */
  b: string;
}

/** Generic exchanges keyed by issue. */
export const CONCERN_EXCHANGES: Record<string, ExchangeLines[]> = {
  immigration: [
    { a: "They changed the forms again.",                       b: "And the old ones don't count, I guess." },
    { a: "Still helping your cousin with the papers?",          b: "Every Sunday. We're on page nine." },
  ],
  healthcare: [
    { a: "The premium went up again, did you see?",             b: "Brutal. Every year, brutal." },
    { a: "My doctor doesn't take my insurance anymore.",        b: "Since when?" },
  ],
  taxes: [
    { a: "Did your tax bill come?",                             b: "It came. I haven't opened it." },
    { a: "They're talking about another reassessment.",         b: "I might have to sell, honestly." },
  ],
  schools: [
    { a: "Did you go to the school board meeting?",             b: "Couldn't. Kid had a soccer thing." },
    { a: "The PTA's pushing back on the budget.",                b: "Good. About time." },
  ],
  housing: [
    { a: "Rents are ridiculous around here.",                   b: "We're looking farther out every week." },
    { a: "You hear about the apartments they want to build?",   b: "I've heard four different numbers." },
  ],
  economy: [
    { a: "Gas is back up over four bucks.",                     b: "And bread. Have you seen bread?" },
    { a: "Work's been slow at the shop.",                        b: "Tell me about it." },
  ],
  safety: [
    { a: "I saw flashing lights again last night.",             b: "Third time this month." },
    { a: "That corner needs a light.",                          b: "I've been saying that for a year." },
  ],
  environment: [
    { a: "The creek smells off again.",                          b: "I called the township. Crickets." },
    { a: "You can't dress for this weather.",                   b: "I keep a coat in the car all year." },
  ],
  education: [
    { a: "Kids' reading scores came back.",                      b: "And?" },
    { a: "There are twenty-nine in her class this year.",        b: "Twenty-nine. I couldn't do it." },
  ],
};

/** Generic fallback exchanges if no concern matches. */
export const FALLBACK_EXCHANGES: ExchangeLines[] = [
  { a: "Did you stay to the end of that meeting?",               b: "Till nine. They were still on item two." },
  { a: "Have you made up your mind?",                            b: "Ask me again after supper." },
  { a: "Everybody has an opinion this month.",                   b: "I have two. I'm saving one." },
  { a: "Did you sleep?",                                         b: "Some. You?" },
  { a: "So where did you land?",                                 b: "You first." },
  { a: "A lot of signs up this week.",                           b: "My neighbor has three. It's a small yard." },
];

/** Relationship-flavored lines, keyed by relationship type. */
export const RELATIONSHIP_EXCHANGES: Record<string, ExchangeLines[]> = {
  friend: [
    { a: "How's the family?",            b: "Loud. The usual." },
    { a: "We need to grab coffee.",     b: "Soon. I mean it this time." },
  ],
  neighbor: [
    { a: "I saw your light on late.",   b: "Couldn't sleep. The dishes got done, anyway." },
    { a: "Need anything from the store?", b: "Eggs. You're a saint." },
  ],
  acquaintance: [
    { a: "How's the weather treating you?", b: "Could be worse. Always could." },
  ],
};

/* ── Persona → exchange-bank keys ──────────────────────────── */

/** Free-text persona concerns ("healthcare costs (no employer insurance)")
 *  mapped onto the CONCERN_EXCHANGES keys. */
const CONCERN_KEYWORDS: Array<[RegExp, string]> = [
  [/health|\baca\b|insurance|medic|premium|hospital|clinic|prescription|drug/i, "healthcare"],
  [/immigra|\bice\b|visa|daca|deport|citizenship|border/i, "immigration"],
  [/\btax/i, "taxes"],
  [/school board|\bpta\b|k-12|classroom|kindergarten|school/i, "schools"],
  [/college|tuition|educat|student|university/i, "education"],
  [/\brent|housing|lease|mortgage|zoning|afford/i, "housing"],
  [/wage|cost of living|business|\bjob|price|inflation|econom|payroll|margin|labor/i, "economy"],
  [/safety|crime|police|lighting|traffic|speeding/i, "safety"],
  [/environment|climate|creek|flood|storm|water quality|pollution|\bgreen\b/i, "environment"],
];

export function concernKey(concern: string): string | undefined {
  for (const [re, key] of CONCERN_KEYWORDS) if (re.test(concern)) return key;
  return undefined;
}

/** First exchange-bank key two residents' concern lists have in common. */
export function sharedConcernKey(a: string[] = [], b: string[] = []): string | undefined {
  const keysA = new Set(a.map(concernKey).filter((k): k is string => !!k));
  for (const c of b) {
    const k = concernKey(c);
    if (k && keysA.has(k)) return k;
  }
  return undefined;
}

/** Persona relationship types ("colleague", "elder", "friend") mapped onto
 *  the RELATIONSHIP_EXCHANGES keys. */
export function relationshipKind(type?: string): string | undefined {
  if (!type) return undefined;
  const t = type.toLowerCase();
  if (/friend|family|spouse|partner|sibling|cousin|mentor|godparent/.test(t)) return "friend";
  if (/neighbo/.test(t)) return "neighbor";
  return "acquaintance";
}

/** Pick a line set, preferring concern → relationship → fallback. */
export function pickExchange(
  sharedConcern: string | undefined,
  relationship?: string | undefined,
): ExchangeLines {
  if (sharedConcern && CONCERN_EXCHANGES[sharedConcern]) {
    const pool = CONCERN_EXCHANGES[sharedConcern];
    return pool[Math.floor(Math.random() * pool.length)];
  }
  if (relationship && RELATIONSHIP_EXCHANGES[relationship]) {
    const pool = RELATIONSHIP_EXCHANGES[relationship];
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return FALLBACK_EXCHANGES[Math.floor(Math.random() * FALLBACK_EXCHANGES.length)];
}

/* ── Unspoken thoughts for personas that ship none ─────────── */

const THOUGHTS = [
  "I never did read the whole thing.",
  "Milk, eggs, and the other thing.",
  "That porch needs paint.",
  "Did I lock the back door?",
  "One straight answer. Just one.",
  "That commute gets longer every year.",
  "Nice light this time of day.",
  "I said I'd call back. I didn't call back.",
];

export function fallbackThought(agentId: string, salt: number): string {
  let h = salt >>> 0;
  for (let i = 0; i < agentId.length; i++) h = Math.imul(h ^ agentId.charCodeAt(i), 0x01000193) >>> 0;
  return THOUGHTS[h % THOUGHTS.length];
}
