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
    // A job that was running when the server stopped can't resume.
    if (job.status === "running" || job.status === "queued") job.status = "failed";
    jobs.set(id, job);
  }
}

export function saveJob(job: Job): void {
  jobs.set(job.id, job);
  fs.mkdirSync(jobDir(job.id), { recursive: true });
  fs.writeFileSync(path.join(jobDir(job.id), "job.json"), JSON.stringify(job, null, 2));
}

export const getJob = (id: string) => jobs.get(id);
export const listJobs = () => [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
