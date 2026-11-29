import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import type { Job } from "./types.js";

const jobs = new Map<string, Job>();

export const jobDir = (id: string) => path.join(config.dataDir, "jobs", id);

export function loadJobs(): void {
  const root = path.join(config.dataDir, "jobs");
  if (!fs.existsSync(root)) return;
  for (const id of fs.readdirSync(root)) {
    const file = path.join(root, id, "job.json");
    if (!fs.existsSync(file)) continue;
    const job = JSON.parse(fs.readFileSync(file, "utf8")) as Job;
    jobs.set(id, job);
  }
}

export function saveJob(job: Job): void {
  jobs.set(job.id, job);
  fs.mkdirSync(jobDir(job.id), { recursive: true });
  fs.writeFileSync(path.join(jobDir(job.id), "job.json"), JSON.stringify(job, null, 2));
}

/** Jobs that were waiting or running when the server stopped; index.ts puts them back in the queue. */
export const unfinishedJobs = () =>
  [...jobs.values()].filter((j) => j.status === "queued" || j.status === "running").sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export const getJob = (id: string) => jobs.get(id);
export const listJobs = () => [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
