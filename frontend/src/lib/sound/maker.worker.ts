/** Makes sounds off the main thread. Asked for a name, answers with samples. */
import { tape } from "./make/index.ts";

self.onmessage = ({ data }: MessageEvent<{ name: string; output: number }>) => {
  const { samples, rate } = tape(data.name, data.output);
  (self as unknown as Worker).postMessage({ name: data.name, samples, rate }, [samples.buffer]);
};
