/**
 * shelf: sounds are made the first time somebody asks for them, and kept.
 *
 * A few seconds of leaves is a hundred milliseconds of arithmetic on an old
 * phone, so it happens in a worker while the town keeps walking. Where there
 * is no worker it is done here, one helping at a time.
 */
import { tape, type Tape } from "./make/index.ts";

/** Seconds of sound made in one helping, when it has to be done here. */
const HELPING = 1;

export class Shelf {
  private readonly made = new Map<string, AudioBuffer>();
  /** Asked for and not here yet. */
  private readonly wanted = new Set<string>();
  private worker: Worker | null = null;

  constructor(private readonly ctx: BaseAudioContext, worker?: () => Worker) {
    try {
      this.worker = worker?.() ?? null;
    } catch {
      this.worker = null;
    }
    if (!this.worker) return;
    this.worker.onmessage = ({ data }: MessageEvent<Tape & { name: string }>) => {
      if (this.wanted.delete(data.name)) this.keep(data.name, data);
    };
    // It could not start, or fell over: whatever is outstanding is made here.
    this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; };
  }

  /** There is work, and it is ours to do. */
  get busy(): boolean { return this.wanted.size > 0 && !this.worker; }

  /** The sound, or null until it is ready. Asking is what gets it made. */
  get(name: string): AudioBuffer | null {
    const ready = this.made.get(name);
    if (ready) return ready;
    if (!this.wanted.has(name)) {
      this.wanted.add(name);
      this.worker?.postMessage({ name, output: this.ctx.sampleRate });
    }
    return null;
  }

  /** One helping, oldest request first. Does nothing while a worker is on it. */
  work(): void {
    if (!this.busy) return;
    let seconds = 0;
    for (const name of this.wanted) {
      this.wanted.delete(name);
      const made = tape(name, this.ctx.sampleRate);
      this.keep(name, made);
      seconds += made.samples.length / made.rate;
      if (seconds >= HELPING) return;
    }
  }

  private keep(name: string, { samples, rate }: Tape): void {
    const buffer = this.ctx.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);
    this.made.set(name, buffer);
  }

  /** Put away what belongs to a town we have left. */
  drop(prefix: string): void {
    for (const shelf of [this.made, this.wanted]) for (const name of [...shelf.keys()]) if (name.startsWith(prefix)) shelf.delete(name);
  }

  close(): void {
    this.worker?.terminate();
    this.worker = null;
    this.made.clear();
    this.wanted.clear();
  }
}
