# Third-Party Notices

Township's own code and original artwork are licensed under the MIT License (see
[LICENSE](LICENSE)). That license does **not** replace the asset-specific terms
below.

This notice covers third-party visual assets, Township adaptations of those
assets, bundled fonts, and production browser software. The source links were
checked against the cited upstream revisions and primary license pages on
2026-07-21, and the inventory was taken again on 2026-12-23. Each section
identifies the files it covers, the applicable license, attribution, and known
modifications.

---

## 1. AI Town campfire

- **Vendored file:** `frontend/public/assets/spritesheets/campfire.png`, a
  byte-for-byte copy of the file AI Town publishes
- **Upstream:** <https://github.com/a16z-infra/ai-town>
- **Revision checked:**
  [`7b242334bfbfef02f7718bded120d431e8f307df`](https://github.com/a16z-infra/ai-town/tree/7b242334bfbfef02f7718bded120d431e8f307df)
- **License:** MIT License
- **License file:**
  <https://github.com/a16z-infra/ai-town/blob/7b242334bfbfef02f7718bded120d431e8f307df/LICENSE>
- **Copyright:** Copyright (c) 2023 a16z-infra

The town scales, lights and composites the fire with other art, and pictures under
`docs/media/` may show it that way.

AI Town's README gives aggregate art credits (including pixel-art generation via
Replicate and Fal.ai) but names no artist or license for this file. The root MIT
license is the only license shipped alongside it, so Township redistributes the
file in reliance on that license.

### License text

```
MIT License

Copyright (c) 2023 a16z-infra

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. 16x16 RPG Tileset and its source works

- **Vendored file:** `frontend/public/assets/tilesets/rpg-tileset.png`
- **Immediate source:**
  [`public/assets/rpg-tileset.png`](https://github.com/a16z-infra/ai-town/blob/7b242334bfbfef02f7718bded120d431e8f307df/public/assets/rpg-tileset.png)
  in AI Town
- **License option used by Township:**
  [Creative Commons Attribution-ShareAlike 3.0 Unported](https://creativecommons.org/licenses/by-sa/3.0/)

AI Town's README identifies its tilesheet sources. The immediate source file is
a compiled adaptation of the following works and retains their attribution
chain:

- **"16x16 RPG Tileset" by hilau** —
  <https://opengameart.org/content/16x16-rpg-tileset>. The author offers the
  work under CC BY-SA 3.0 or GPL 3.0. Township uses the CC BY-SA 3.0 option.
- **"16x16 Game Assets" by George Bailey** —
  <https://opengameart.org/content/16x16-game-assets>, licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hilau identifies
  this as a principal source work.
- **"LPC Thatched-roof Cottage" by bluecarrot16** —
  <https://opengameart.org/content/lpc-thatched-roof-cottage>, licensed
  CC BY-SA 3.0 or GPL 3.0+. That work in turn credits:
  - **"LPC Base Assets" by Lanea Zimmerman (Sharm) and Daniel Armstrong
    (HughSpectrum)** —
    <https://opengameart.org/content/liberated-pixel-cup-lpc-base-assets-sprites-map-tiles>
  - **"LPC art entry" by Casper Nilsson** —
    <https://opengameart.org/content/lpc-cnilsson>

### Modification and ShareAlike notice

- Hilau documents extensive recoloring, extensions, and new terrain,
  buildings, roofs, interiors, and objects on the source page.
- AI Town compiled the source art into a 1600×1600-pixel sheet. AI Town does
  not publish a per-tile change log for that compilation.
- Township copied AI Town's compiled `rpg-tileset.png` byte-for-byte without
  changing the sheet.
- Township recolors the tiles it draws from the sheet, which in the maps that
  ship are eight pieces of lawn: `scripts/mapgen/grade.py` and `scripts/mapgen/seasons.py` map each
  source color to one of Township's own palette, in the browser and in rendered
  pictures alike. The drawing itself is not changed.
- The previews, postcards, overworld pictures and ready-painted grounds
  (`*.ground.webp`) under `frontend/public/assets/maps/` are new rendered
  arrangements of tiles, some of them recolored tiles from this sheet. Game-scene captures under `docs/media/`
  may further scale, crop, light, or composite those arrangements with Township
  art and UI.
- The `.tmj` files under `frontend/public/assets/maps/` are Township-authored
  layout data that reference tile identifiers; they do not embed the source
  pixels.

The adapted tile artwork in `rpg-tileset.png` and in rendered images that
reproduce it is distributed under CC BY-SA 3.0. Township's separable code,
layout data, UI, and original artwork retain their stated licenses. No source
artist or project endorses Township.

---

## 3. Newsreader and Inter typefaces

- **Newsreader upstream** (reading text and titles):
  <https://github.com/google/fonts/tree/main/ofl/newsreader>
- **Inter upstream** (controls and labels):
  <https://github.com/google/fonts/tree/main/ofl/inter>
- **License:** SIL Open Font License, Version 1.1
- **Newsreader copyright:** Copyright 2020 The Newsreader Project Authors
- **Inter copyright:** Copyright 2020 The Inter Project Authors

The self-hosted webfonts at `frontend/src/assets/fonts/newsreader-latin.woff2`,
`newsreader-italic-latin.woff2` and `inter-latin.woff2` are format-converted,
Latin-subset versions of the upstream variable fonts. Inter is further limited to
its text size and to weights 400 to 700. Township made no glyph-design changes.
The complete OFL texts and copyright notices ship at
`frontend/public/assets/fonts/Newsreader-OFL.txt` and `Inter-OFL.txt`.

---

## 4. Production browser software

The production frontend bundle includes the following MIT-licensed packages
and their runtime dependencies, at the versions in `frontend/package-lock.json`:

| Package | Copyright notice |
|---|---|
| Phaser | Copyright (c) 2024 Richard Davey, Phaser Studio Inc. |
| eventemitter3 | Copyright (c) 2014 Arnout Kazemier |
| React | Copyright (c) Meta Platforms, Inc. and affiliates. |
| React DOM | Copyright (c) Meta Platforms, Inc. and affiliates. |
| Scheduler | Copyright (c) Meta Platforms, Inc. and affiliates. |
| React Router | Copyright (c) React Training LLC 2015–2019; Remix Software Inc. 2020–2021; Shopify Inc. 2022–2023 |
| React Router DOM | Copyright (c) React Training LLC 2015–2019; Remix Software Inc. 2020–2021; Shopify Inc. 2022–2023 |
| cookie | Copyright (c) 2012–2014 Roman Shtylman; Copyright (c) 2015 Douglas Christopher Wilson |
| set-cookie-parser | Copyright (c) 2015 Nathan Friedly |

Phaser carries other people's code inside it, which travels with the bundle:

| Inside Phaser | License | Copyright notice |
|---|---|---|
| Matter.js 0.20.0 | MIT | Copyright (c) Liam Brummitt and contributors. |
| poly-decomp.js | MIT | Copyright (c) 2013 Stefan Hedman |
| RBush | MIT | Copyright (c) 2016 Vladimir Agafonkin |
| quickselect | ISC | Copyright (c) 2018, Vladimir Agafonkin |
| Earcut | ISC | Copyright (c) 2016, Mapbox |
| Simplify.js | BSD-2-Clause | Copyright (c) 2017, Vladimir Agafonkin. All rights reserved. |

The following MIT text applies to every package above that is not listed as ISC
or BSD-2-Clause:

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The ISC License, for Earcut and quickselect:

```
Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

The BSD-2-Clause License, for Simplify.js:

```
Redistribution and use in source and binary forms, with or without modification, are
permitted provided that the following conditions are met:

   1. Redistributions of source code must retain the above copyright notice, this list of
      conditions and the following disclaimer.

   2. Redistributions in binary form must reproduce the above copyright notice, this list
      of conditions and the following disclaimer in the documentation and/or other materials
      provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR
TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

---

## 5. Township-created assets

For clarity, the following are Township-authored and covered by Township's MIT
license, not by the third-party licenses above:

- `frontend/public/assets/tilesets/township-modern.png` — painted by
  `scripts/mapgen/moderntiles.py` and `scripts/mapgen/kit/`. Its first 30 rows
  were generated with a palette sampled from the vendored RPG sheet; everything
  below them is original. No source tiles are copied. `township-places.png` and
  `township-ground.png`, beside it, are painted by the same kit.
- Every resident, portrait and passer-by in the product — painted at runtime by
  `frontend/src/game/people/` from the looks in the scenario package.
- `frontend/public/assets/maps/**/*.tmj` — original map layout and collision data.
- Textures generated at runtime by `frontend/src/game/pixelTextures.ts` and
  `frontend/src/game/town/propArt.ts`.
- Every sound in the product — synthesized at runtime by
  `frontend/src/lib/sound/`. No recordings are used.

When these assets are combined with third-party art in a rendered scene, the
applicable third-party attribution and license remain in force for that art.

---

## Art in earlier versions

Until December 2026 the residents were drawn with other people's art, and the
repository held files that nothing uses today: 25 character sheets and a speech
bubble from Stanford's *Generative Agents* (Apache License 2.0), the folk sheet and
three effects from AI Town (MIT), Luis Zuno's Tiny RPG - Forest player (CC0), and
the Cinzel typeface (SIL Open Font License). They are gone from this version. The
full notices for them are in this file as it stood at the time: see it at the tag
[`v0.1.0`](https://github.com/StevenWang-CY/township/blob/v0.1.0/THIRD_PARTY_NOTICES.md).

---

## Provenance qualifications

- **AI Town campfire:** AI Town's root MIT license is the only license published
  alongside the file in Section 1, and its README maps no creator to it. Township
  therefore cannot provide a more specific authorship chain.

Downstream distributors whose policy requires an independent, per-file asset
license should treat that as an unresolved provenance risk and replace the file
before redistribution. The OpenGameArt tile sheet and the Google Fonts files have
the specific source and license chains documented above.
