# Township's mark

A town begins with the second house. The mark is two of them, side by side, and
together they are a closing quotation mark: in this town, the houses speak. A
window is lit in one and the door stands open in the other, because it takes two
to have a conversation.

It belongs after the name, where a closing mark goes: **Township”**. On the
[cover](../cover.png) the smoke of two chimneys opens the quotation, and the
mark closes it.

| File | What it is | Use it for |
|---|---|---|
| `lockup.svg`, `lockup-dark.svg` | The name, closed by the two houses | Almost everything |
| `mark.svg`, `mark-dark.svg` | The houses alone | Where the name is already nearby |
| `icon.svg`, `icon-512.png`, `icon-128.png`, `icon-32.png` | The houses against an evening sky | App icons, avatars, browser tabs |
| `wordmark.svg`, `wordmark-dark.svg` | The name alone | Plain text, one color |

The `-dark` files are for dark backgrounds. Their walls are cut away round the
lights, so that the lamp never has to shine against cream.

## How it is drawn

The numbers are in [`frontend/src/lib/mark.ts`](../../../frontend/src/lib/mark.ts),
where the app draws it from as well. `node scripts/brand/mark.mjs` writes every
file here from them.

- **One wall runs on into the tail.** The right wall of each house turns under it
  and becomes the tail of the quotation mark, in a single stroke that keeps its
  weight and ends cut at a slant, as Newsreader's own does.
- **The roof is a true 45 degrees**, and its peak stands level with the top of the
  *h* in the name.
- **Two houses, the same but for their lights.** A quotation mark is two equal
  strokes. What tells neighbors apart is who has a light in the window and who
  is at the door.
- **It is drawn twice.** Below about 24 pixels the four panes become one square and
  the gap between the houses opens, on a grid of 16.

| Color | | |
|---|---|---|
| Ink | `#2B2230` | Walls by day. The outline color of everybody in town |
| Paper | `#FBF7EE` | Walls by night |
| Lamp | `#EFA42B` on ink, `#E8962A` on paper, `#FFE6A8` at dusk | The lights, and nothing else |
| Dusk | `#B4727A` to `#E09A74` to `#F6D093` | The sky behind the icon |

## Please

- Leave half a house of space around it.
- Do not put the houses before the name, turn them round, give both the same
  light, or light them in a color that stands for a side.
- Do not set the mark small enough to lose the lights, about 12 pixels high.
- Say *a simulation, not a poll* wherever the cover goes without its last line.

## In a README

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/brand/lockup-dark.svg">
  <img src="docs/media/brand/lockup.svg" alt="Township" width="380">
</picture>
```

The name is set in Newsreader Medium at its display size (SIL Open Font License)
and kept as outlines, so it looks the same where the font is not installed.
