/** counting — numbers as a sentence says them, on one line with what they count. */
import { count, Count } from "../../../lib/story/words";

export { count, Count };

/** "once", "twice", "three times", "14 times" */
export function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${count(n)}\u00a0times`;
}

/** "one talk", "14 talks" */
export function some(n: number, one: string, many = `${one}s`): string {
  return `${count(n)}\u00a0${n === 1 ? one : many}`;
}
