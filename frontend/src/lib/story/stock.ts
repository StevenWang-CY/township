/**
 * stock — lines the engine wrote itself.
 *
 * The engine behind the recorded campaigns voiced its generated neighbors, and
 * whoever they talked to, in a couple of dozen sentence frames, and the
 * zero-key mock provider in a few more. They keep a town murmuring, but nobody
 * should be quoted in them, so the storyteller recognises the frames and
 * leaves those talks in the background. (Written residents have had their own
 * words since, whatever the provider.)
 */

/** "Honestly, ..." and the other ways a frame opens. */
const OPENER = /^(?:Mira|Oye|Bueno|Te digo|Honestly|Look|I'll tell you|Between us|The way I see it|You know), /;

const NEIGHBOR_FRAMES = [
  /is the only one talking straight about /,
  /^on .+ actually has a plan — the rest is noise/,
  /^I keep coming back to .+ because of /,
  /, mostly over .+\. Nothing else has moved me/,
  /^if .+ matters to you, it's .+\. Full stop/,
  /^on .+ I go back and forth\. Nobody's convinced me yet/,
  /^I'm still weighing .+\. Ask me next week/,
  / (?:is|are) the thing, and I don't hear a real answer on /,
  /^I'll decide late\. .+ what I'm watching/,
  /^Glad we see .+ the same way\./,
  /^That's what I've been saying about /,
  /^Right — .+\. Same here/,
  /^What's pushing you toward /,
  /^So .+ — why\?/,
  /^Convince me on /,
  /^(?:that changes things for me|that's exactly why I'm where I am|that gives me pause, honestly|that doesn't move me much|that's something) — it comes down to /,
];

const MOCK_FRAMES = [
  /keeps me up at night\. I want a real plan before decision day, not another speech/,
  /^I keep coming back to .+\. Everyone around here feels it, and none of the options/,
  /^You know how I feel about .+ — it hits people like us first/,
  /^Between you and me, .+ has only gotten worse this year/,
  /^My family talks about .+ at the dinner table every week/,
  /^Honestly, on .+ I'm still torn\. What's pushing you toward /,
  /^On .+ I go back and forth\. Nobody's convinced me yet/,
  /^Glad we see .+ the same way — .+ is the one who'll actually deal with it/,
  /^Here's my problem with that on .+: .+ is the only one with a real plan for it/,
  /^I read this twice\. Anything touching /,
  /^This lands close to home — with .+ already squeezing us/,
  /^Maybe it's overblown, but with .+ on my mind/,
];

/** Is this one of the engine's own sentence frames? */
export function isStock(text: string): boolean {
  const line = text.trim();
  if (MOCK_FRAMES.some((frame) => frame.test(line))) return true;
  const opener = OPENER.exec(line);
  if (!opener) return false;
  // Older recordings capitalised the frame after its opener, or did not.
  const body = line.slice(opener[0].length);
  const lowered = body.charAt(0).toLowerCase() + body.slice(1);
  return NEIGHBOR_FRAMES.some((frame) => frame.test(body) || frame.test(lowered));
}
