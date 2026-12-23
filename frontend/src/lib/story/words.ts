/** words — small matters of phrasing the narrator needs. No facts in here. */
import { TOPIC_MAX } from "./pace.ts";

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
  "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function spelled(n: number): string {
  if (n < 20) return ONES[n];
  return n % 10 === 0 ? TENS[n / 10] : `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}`;
}

/** Numbers up to ten in words, larger ones in figures. */
export const count = (n: number): string => (Number.isInteger(n) && n >= 0 && n <= 10 ? spelled(n) : String(n));
/** A sentence never opens with a figure. */
export const Count = (n: number): string => (Number.isInteger(n) && n >= 0 && n < 100 ? capital(spelled(n)) : String(n));

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function list(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function utc(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

/** "Friday, March 27" */
export function longDate(iso: string): string | null {
  const d = utc(iso);
  return d ? `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` : null;
}

export function daysBetween(from: string, to: string): number | null {
  const a = utc(from);
  const b = utc(to);
  return a && b ? Math.round((b.getTime() - a.getTime()) / 86_400_000) : null;
}

/** "at half past six", "at nine", "at seven in the morning" */
export function clockPhrase(clock: string | null): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(clock ?? "");
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const named = spelled(((hour + 11) % 12) + 1);
  const part = hour < 11 ? " in the morning" : "";
  if (minute === 0) return hour === 12 ? "at noon" : `at ${named}${part}`;
  if (minute === 30) return `at half past ${named}${part}`;
  return `just after ${named}${part}`;
}

/** Places a neighbor would not say in capitals. The engine's twin of this is
 *  backend/core/places.py. */
const COMMON_PLACE = /^(?:Public Library|Library|Factory|Church|High School|Community Center|Community Fields|Sports Fields|Town Hall|Corporate Park|Public Housing|Residential Area|Indian Grocery|Hindu Temple|Art Museum|Commercial Strip|Residential Cul-de-sacs)$/;

/** "at the library", "in Town Park", "on Blackwell Street" */
export function placePhrase(place: string): string {
  const name = place.trim().replace(/'/g, "’");
  if (COMMON_PLACE.test(name)) {
    const said = name.replace(/^Public (?=Library)/, "").toLowerCase().replace("hindu", "Hindu").replace("indian", "Indian");
    const lead = /area|cul-de-sacs/.test(said) ? "in" : said.endsWith("strip") ? "on" : said.endsWith("housing") ? "by" : "at";
    return said === "church" ? "at church" : `${lead} the ${said}`;
  }
  if (/\b(?:Street|St|Road|Rd|Avenue|Ave|Row|Lane|Bridge|Highway|Route \d+)$/.test(name) || /^Route \d+/.test(name)) {
    return /Bridge$|^The /.test(name) ? `on the ${name.replace(/^The /, "")}` : `on ${name}`;
  }
  if (/^(?:Lake|Pond)\b/.test(name)) return `by ${name}`;
  if (/\b(?:River|Creek|Canal|Lake)$/.test(name)) return `by the ${name}`;
  if (/\b(?:Park|Subdivision|Plaza|Square|Gardens?|Housing)$/.test(name)) return `${/Plaza|Square|Housing/.test(name) ? "at" : "in"} ${name}`;
  if (/\b(?:Market|Ruins|Firehouse|Library|Community Event|Diner|Stop)$/.test(name)) return `at the ${name.replace(/^The /, "")}`;
  return `at ${name}`;
}

/** What people call a town: "Parsippany", not "Parsippany-Troy Hills". The
 *  whole name belongs on the town's own title, and nowhere else. */
export function shortTownName(name: string): string {
  if (name.length <= 14) return name;
  const head = name.split(/[-\u2013\u2014]/)[0].trim();
  return head.length >= 4 ? head : name;
}

/** A label for a subject: what is in front of the brackets and the dash. */
export function shortTopic(topic: string): string {
  let t = topic.replace(/\s*\([^)]*\)/g, "").split(/\s[—–]\s/)[0].trim().replace(/[.,;:]+$/, "");
  if (t.length > TOPIC_MAX) {
    const joint = t.slice(0, TOPIC_MAX + 1).search(/\s(?:and|or|of|for|that|threatening|approaching|without|despite|where|whose|when|if|in|on|with)\s(?!.*\s(?:and|or|of|for|that|threatening|approaching|without|despite|where|whose|when|if|in|on|with)\s)/);
    t = joint > 8 ? t.slice(0, joint) : t.slice(0, TOPIC_MAX + 1).replace(/\s+\S*$/, "");
  }
  // It is always said in the middle of a sentence.
  return t.replace(/\s+(?:and|or|of|for|the|a|in|on|to|with|that)$/i, "").replace(/^(?:The|A|An|Our|My|Their) /, (w) => w.toLowerCase());
}

/** Spanish by its small words, so that it is read out as Spanish. */
export function tongueOf(text: string): "es" | undefined {
  return (text.match(/\b(?:que|los|las|para|una|por|pero|como|del|con|mi)\b/g)?.length ?? 0) >= 4 && !/\b(?:the|and|with)\b/.test(text) ? "es" : undefined;
}
