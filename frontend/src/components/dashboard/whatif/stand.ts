/**
 * stand — people standing close, as for a photograph.
 *
 * The front row is full, whoever is left over stands at the back, and nobody
 * stands directly behind anybody, so every face is seen. Pure module.
 */
export interface Standing {
  /** From the back row to the front, left to right. */
  places: Array<{ x: number; y: number }>;
  width: number;
  rows: number;
}

/** This many can stand side by side before anybody has to stand behind. */
const A_ROW = 8;

/** `most` is the widest row there is room for; `pitch` the space between two
 *  neighbors, and `depth` between two rows. */
export function standTogether(people: number, most: number, pitch: number, depth: number): Standing {
  const across = Math.max(1, Math.min(most, people <= A_ROW ? people : Math.ceil(Math.sqrt(people * 4))));
  const rows = Math.ceil(people / across);
  const slack = rows > 1 ? 0.5 : 0;
  const places: Standing["places"] = [];
  for (let row = 0; row < rows; row++) {
    const here = row === 0 ? people - across * (rows - 1) : across;
    // Every other row is half a place over; a short row may be there already.
    const over = ((rows - 1 - row) % 2 - ((across - here) % 2)) / 2;
    for (let i = 0; i < here; i++) places.push({ x: (slack + across / 2 + i - (here - 1) / 2 + over) * pitch, y: row * depth });
  }
  return { places, width: (across + 2 * slack) * pitch, rows };
}
