# Product media

Pictures of Township. All but the cover are photographs of the product at a real
moment: nothing is a mockup and nothing is staged by hand, the scripts reach each
moment the way a visitor would. The cover is painted, by the town's own art kit
and the painter that draws its residents.

```bash
make capture-setup   # once
make capture-media   # everything that comes from the recordings
```

The pictures in `live/` need a server with the mock residents.
[`scripts/capture/README.md`](../../scripts/capture/README.md) says how to start
one, what each part of the scripts takes, and how to take only some of it.

| Artifact | What it shows |
|---|---|
| [`hero.webp`](hero.webp) | The opening of the project's README: the recorded campaign in Dover, directing itself |
| [`cover.png`](cover.png) | The cover: two chimneys open a quotation over the town at dusk, and the mark closes it |
| [`social-preview.png`](social-preview.png) | The same at 1280×640, for the card a link unfolds into |
| [`details/`](details/) | The README's close-ups: why Carlos changed his mind, his page, a corner of the map, the ledger's threads, an answer from Maria, everybody's answer to one headline, and Millbrook by the river |
| [`demo-player/`](demo-player/) | A visit to the demo, in order: the title page, a talk, a change of mind, who moved whom that day, one resident's page, the polls, the count, the results, the map, the ledger, and the news |
| [`scene/`](scene/) | Every shipped town whole, by day and by night, and both district atlases |
| [`live/`](live/) | What needs a running server: arriving in town, standing in the street, talking to a resident, a question put to everybody at once, the ledger while a campaign is being lived, and the recap |
| [`mobile/`](mobile/) | The map and a town at 390×844 |
| [`brand/`](brand/) | The mark, the name, the icon, and the thinking behind them |
| [`residents/`](residents/) | Nine residents, painted by the painter that draws them in the town |

A page error, a console error or a failed request stops the scripts. That makes a
regression easy to see. It does not make a picture good, so look at every one
before committing it.

Where the art comes from, and under which license, is recorded in
[`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).

## Visual baselines

`frontend/e2e/visual.spec.ts` keeps a picture of the map, the town by day and
night, the count, the ledger once the count is in, and the town on a phone, at 1×
and 2× device pixels. Fonts and GPU rasterisation differ per
machine, so the baselines under `frontend/e2e/__snapshots__/` are rendered
only inside the Playwright container, and the spec is skipped locally unless
`VISUAL=1` is set.

```bash
# from the repository root — compare against the committed baselines
docker run --rm -v "$PWD":/work -v /work/frontend/node_modules -w /work/frontend --ipc=host \
  mcr.microsoft.com/playwright:v1.61.1-noble bash -lc "npm ci && npm run test:visual"

# (the anonymous volume on frontend/node_modules keeps the container's Linux
#  install from overwriting your host's macOS/Windows node_modules)
# regenerate after an intentional visual change (review the diff before committing)
docker run --rm -v "$PWD":/work -v /work/frontend/node_modules -w /work/frontend --ipc=host \
  mcr.microsoft.com/playwright:v1.61.1-noble bash -lc "npm ci && npm run test:visual:update"
```

Without Docker, open a pull request: when the comparison fails, CI keeps every
picture it took as the `visual-differences` artifact, and the `*-actual.png` files in
it are the new baselines.

Tolerances: 1% of pixels for DOM surfaces, 2% for canvas stills (the world
clock is frozen with `__town.freeze()` before each canvas shot).
