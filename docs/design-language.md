# Design language

Township looks like an illustrated almanac of a town making up its mind: a
living picture, and good paper around it. This page is the short version of
how that is done, for anyone adding a screen, a prop or a sentence.

## The idea

The town is the interface. People, light and distance carry as much of the
meaning as they can; words are set in real type on top and kept few. Whatever
is on screen should be something a neighbor could tell you: who, where, when,
and why. Numbers come after people.

## Color

Everything lives on one sheet of warm paper and is drawn in one ink. The
values are in `frontend/src/styles/tokens.css`.

| Role | Token | Use |
|---|---|---|
| Page | `--color-surface-1` | What the town dissolves into. It follows the hour. |
| Recess | `--color-surface-2` | A field or a track cut into the page. |
| Sheet | `--color-surface-3` | Panels and cards laid on the page. |
| Ink | `--color-ink`, `-2`, `-3` | Aubergine, the outline color of every resident. All three pass 4.5:1 on every surface. |
| Lamplight | `--color-accent` | What is happening now. Never decoration. |
| Evergreen | `--color-forest` | Focus, links, selected controls. |

Stance colors come from the scenario and only ever mean a stance. No accent,
category or chart series may borrow one. Color never says it alone: a stance
is always a ring *and* a word.

The world has one palette, so that nothing on the ground is louder than the
people standing on it: light runs warm, shade runs cool, outlines are ink. New
art is painted in its final colors, from the ramps in `scripts/mapgen/kit/`. The
older sheets are brought to the same palette by `scripts/mapgen/grade.py`.

## Type

Two voices and five sizes, and no page needs another.

| Role | Token | Use |
|---|---|---|
| Display | `--type-display` | The one line a page opens with. |
| Title | `--type-title` | The parts of a page. |
| Text | `--type-text`, `--type-line` | Everything told or said: stories, speech, names, reasons. The second is the same type for a line that stands alone. |
| Control | `--type-ui` | What is pressed, and the name of a field. |
| Note | `--type-note` | When, where, how many. |

The first three are **Newsreader**, for whatever is told or said. The last two
are **Inter**, for whatever is pressed or noted. `--type-poster` is for a cover:
the title page of a town and the date a day opens with. `--type-tick` is for the
marks along a drawing's edge, never a sentence.

- **More weight or more room, never another face.** What matters more is set in
  the same type, heavier (`--strong-text`, `--strong-note`) or with more space.
- **A page opens the same way everywhere.** A note, the question in quiet ink,
  and one line of display that answers it.
- **Quotation marks are the residents'.** Whatever one of them said or thought
  stands in marks, on the page and in a balloon, and the first mark hangs in the
  margin. Whatever has none is the narrator's, and names its source before it
  speaks ("After talking with Esperanza"). Only a conversation with a visitor
  goes without: a face on one side and a slip on the other are marks enough.
- **Italic is for a word somebody leans on**, and nothing else. A thought is
  upright, in quieter ink.
- **Links are underlined and regular.** Two links in a row do not make a menu.
- **A field is a button when you pick from it and a voice when you write in it.**
  `.input` and `.input--words` in `ui.css` are the only two.
- **A measure is about sixty characters.** A long account runs in columns, not in
  one ribbon down an empty page, and figures go in a table and not in a sentence.
- No all-caps, no letterspaced eyebrows. Tabular figures for anything that
  changes in place.
- Real punctuation: curly quotes, en dashes in ranges, one ellipsis character.

The sizes are set in `tokens.css` and nowhere else;
`frontend/scripts/tokenize.test.mjs` holds every other sheet to them.

## Shape and depth

Paper on paper. Corners are 3 to 10 px, borders are hairlines, shadows are a
contact line and a soft fall. No glass, no gradients on controls, no glow
except from lamps. One primary button per view, in ink.

## Light

The hour is information. Morning is low and gold, noon is plain, dusk is mauve
with the lamps coming on one by one, night is blue with warm windows. Nobody is
left in the dark: faces keep more light than the street does, and after dark
every figure has a thin lit edge.

## People

- 16 px is a meter. A resident is about 28 px tall; doors, cars and benches are
  sized to them.
- Everyone is an individual. Looks come from the scenario's `cast.json`, or are
  derived from the persona. Never signal origin, belief or politics with a
  costume.
- Distance is feeling: 18 px is close, 26 is even, 34 is at odds. Rings open
  toward the viewer, and the person a talk will change faces us.
- One voice at a time. Two hundred milliseconds between turns, most of a second
  before an unwelcome answer.

## Setting a scene

- **A cover first.** A town opens on its title page: the place just before it
  wakes, what is at stake in two sentences, and the people it is about. Turn it
  and the sun comes up.
- **The place is behind the people.** A talk at the diner happens in front of the
  diner, close enough that the front of it fills the picture. A talk in the park
  is on the grass, by the water if there is any.
- **Nothing hangs in front of a face.** Trees, flags, signs and roofs are drawn
  over whoever stands behind them, so a spot is only used if the people on it can
  be seen. `game/town/scout.ts` picks the spots; `Sight` knows what covers what.
- **The same people keep the same corner.** Two friends who meet at the station
  meet at their end of it, on the first day and on the last.

## How a mind changes

It is the one thing the town is about, so it is always told the same way, in
four parts that a viewer can learn to read:

1. Somebody says something that lands. The words leave a small light, in the
   color of whoever said them, and it goes to the listener's shoulder.
2. They carry it. Through the rest of the day, home, and sometimes for a week.
3. It sinks in. They stop to think, the light goes down into the ring they stand
   in, and the ring takes a new color. The page and the river turn with it.
4. We are told why. Each reason is one the record gives, said beside the face it
   came from. An editor may put it in a plain sentence, but may not add one. A
   change with no recorded reason says so.

At the end of a day the lights go out and the threads come up: who took what
from whom, all across town. Nothing here is random. Two people who agree stand
closer; one who has just been moved stays where they are a while.

## Motion

Things move because someone moved them. Ease in and out, 200 ms for controls,
about a second for the camera, and hold still between. A camera shot lasts at
least two and a half seconds. With reduced motion every glide is a cut and every
fact is still there.

- **People walk.** Nobody slides, spins on the spot or appears. They lean into
  the first step, round corners, ease up as they arrive, and hurry a little when
  they are late. Somebody out of sight may cover ground faster; somebody on
  screen may not.
- **Two clocks.** The story has its own time: people, words, light and lines run
  at its speed and stand still when it is paused. The camera, the weather and
  the controls run on real time, because they belong to the visitor.
- **The visitor holds the camera.** Drag, wheel, pinch or a key takes it at once,
  and nothing takes it back except the button that says so. The story goes on
  without it.
- **People make room.** Two who meet each give half, on the side that has it. The
  one behind falls in behind, and where two ways cross one of them waits. Nobody
  cuts between two people who are talking, a door lets people out one at a time,
  and when the steps are full the next one goes in.
- **The story waits for people.** Nobody speaks until both have arrived. In the
  morning they are already on their way to their first talk.
- **The train keeps the town's hours.** Where a line ends, it stands at the
  platform, leaves, and comes back; in the evening it brings a few people home,
  and the last one of the night stays. It never carries anybody in the story.

## Pixels

Pixel art is enlarged by a whole number, the same one for the whole picture.
Ground, buildings, people and props share one texel size; nothing in the world is
scaled by a fraction, rotated or blurred. Light, shadow, weather and paper are
washes laid over it, and are never pixelated. Words are never drawn in the canvas;
the one exception is a sign that is part of the place, and there is one diner.

## Sound

The town is silent until somebody asks to hear it. Then it is a small town heard
from a bench: what the hour, the season and the weather would bring, from where it
is on the map. A car, a door or a train is heard when it can be seen. Nothing is a
recording and nothing loops. It sits near -41 LUFS and gives way to words: 3.5 dB
under a speech card, 14 dB under a voice.

There are two musical ideas. A change of mind is three notes, the same three for
every option; a new day is one open chord. Nothing else has a tune, and no sound
says whether the news is good or bad.

## Words

- Say residents, neighbors, people. Not agents, NPCs, users or sprites.
- Say days and hours. Not rounds or phases.
- Narration is past tense, third person, one idea, 84 characters at most. It
  states what the record contains and never predicts, ranks or generalizes from
  residents to voters.
- Quotes are exact. A cut may end a sentence early or come in late, and is then set
  like a sentence; no word is added, changed or moved. It has to follow from what
  was said before it: if the question was cut, cut the answer too.
- Where a sentence was left out of a recording before it was published, "[…]"
  stands in its place, and a line below says why. The story never quotes across one.
- A caption never says what the next line will say, or what the last one said.
- Mostly no contractions in the narrator's voice; residents use them as they like.
- The narrator says nothing about a real candidate beyond how a resident leaned.
  What a resident says about one stays an opinion.
- "A simulation, not a poll" stays on screen, whatever else is hidden.

## Before it ships

Look at it at 390, 820, 1280 and 1440 px, at noon and at night, with a mouse and
with only a keyboard, with motion and without, and in high contrast. Then ask of
every element what would be lost without it.
