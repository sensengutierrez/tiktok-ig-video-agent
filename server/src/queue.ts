import { runPipeline } from "./pipeline.js";
import type { Job } from "./types.js";

/**
 * One job at a time. Render's free plan has a small CPU, so running several ffmpeg jobs
 * at once makes every job slow. Extra jobs wait here with status "queued".
 */
const waiting: Job[] = [];
let busy = false;

export function enqueue(job: Job): void {
  waiting.push(job);
  void drain();
}

export const queueLength = () => waiting.length + (busy ? 1 : 0);

async function drain(): Promise<void> {
  if (busy) return;
  const job = waiting.shift();
  if (!job) return;
  busy = true;
  try {
    await runPipeline(job);
  } catch (err) {
    console.error("pipeline crashed", job.id, err);
  } finally {
    busy = false;
    void drain();
  }
}

/** Resolves once nothing is queued or running (used by tests). */
export async function idle(): Promise<void> {
  while (queueLength() > 0) await new Promise((r) => setTimeout(r, 50));
}
