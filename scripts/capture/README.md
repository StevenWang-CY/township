# Product-media capture

Every picture under `docs/media/` is a photograph of the product. `capture.mjs`
serves the built demo, plays the recordings and takes them; it calls no model
and reads no credential.

```bash
make capture-setup                              # once: Playwright's Chromium
make capture-media                              # build the demo, take everything
node scripts/capture/capture.mjs film towns     # or only some of it
```

| Part | What it takes |
|------|---------------|
| `film` | `hero.webp`: the replay of Dover directing itself, frame by frame on a clock the script controls, so its timing does not depend on the machine (`film.mjs`, `make_film.py`) |
| `pages` | The product's pages, reached through steps of Dover's story, and the two atlases |
| `details` | The README's close-ups: one thing each, near enough to read, at twice the density |
| `towns` | Each town whole, one pixel to a pixel, by day and by night |
| `phone` | The map and a town at 390×844 |
| `cover` | The cover, and the 1280×640 card a link unfolds into (`scripts/brand/cover.mjs`: painted, not photographed) |
| `faces` | The README's residents, painted by the game's own painter (`residents.mjs`) |

Moments are found by what they are (a step of the story, a tab, a click), so a
new recording needs at most new scene titles in `film.mjs` and `capture.mjs`.
A page error, a console error or a failed request fails the run. Look at every
picture before committing it: this makes a regression easy to see, not
automatically beautiful. `TOWNSHIP_CAPTURE_OUT=<dir>` writes somewhere else
first.

`live.mjs` covers what a recording cannot show: moving in, walking up to
somebody and talking, a question put to every resident at once, and a campaign
while it is being lived. The residents are played by the deterministic mock, so
it needs no key and costs nothing. The top of the file says how to start the
server for it. It writes to `docs/media/live/`, and its `details` part takes the
two close-ups that need somebody to answer.
