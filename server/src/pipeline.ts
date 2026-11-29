import path from "node:path";
import { agentsFor } from "./agents/index.js";
import { config } from "./config.js";
import { jobDir, saveJob } from "./store.js";
import { refreshThumb } from "./thumb.js";
import type { AgentTask, Job } from "./types.js";

/** Public URL for a file inside the data dir. */
export const mediaUrl = (abs: string) => "/media/" + path.relative(config.dataDir, abs).split(path.sep).join("/");

export function planTasks(job: Job): AgentTask[] {
  return agentsFor(job.kind).map((a) => ({
    agent: a.id,
    title: a.title,
    task: job.kind === "montage" && a.id === "formatter" ? "Pagsamahin ang videos at photos sa isang video" : a.task,
    status: "queued",
    logs: [],
  }));
}

export async function runPipeline(job: Job): Promise<void> {
  const workDir = jobDir(job.id);
  const shared: Record<string, unknown> = {};
  let current = path.join(config.dataDir, job.input);
  job.status = "running";
  saveJob(job);
  let thumbs = 0;
  const thumb = async (src: string) => {
    const t = await refreshThumb(workDir, src, ++thumbs);
    if (t) job.thumb = mediaUrl(t);
  };
  await thumb(job.kind === "montage" && job.inputs?.length ? path.join(config.dataDir, job.inputs[0].path) : current);
  saveJob(job);

  for (const agent of agentsFor(job.kind)) {
    const task = job.tasks.find((t) => t.agent === agent.id)!;
    task.status = "running";
    task.startedAt = new Date().toISOString();
    saveJob(job);
    const t0 = Date.now();
    let lastSave = 0;
    try {
      const res = await agent.run({
        job, inputPath: current, workDir, shared,
        log: (m) => task.logs.push(m),
        progress: (p) => {
          task.progress = Math.round(p * 100) / 100;
          // The HQ polls every couple of seconds; saving more often than that is wasted disk work.
          if (Date.now() - lastSave > 1000) {
            lastSave = Date.now();
            saveJob(job);
          }
        },
      });
      task.status = res.status;
      task.summary = res.summary;
      task.metrics = res.metrics;
      if (res.outputPath) {
        current = res.outputPath;
        task.output = mediaUrl(res.outputPath);
        await thumb(current);
      }
    } catch (err) {
      task.status = "failed";
      task.error = (err as Error).message;
      task.summary = "May error. Tuloy pa rin ang ibang agents gamit ang huling maayos na file.";
    }
    task.progress = undefined;
    task.finishedAt = new Date().toISOString();
    task.durationMs = Date.now() - t0;
    saveJob(job);
  }

  job.finalOutput = mediaUrl(current);
  job.status = job.tasks.some((t) => t.status === "failed") ? "failed" : "done";
  saveJob(job);
}
