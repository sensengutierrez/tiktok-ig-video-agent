import { useEffect, useState } from "react";
import { getJSON } from "../api";
import type { Job } from "../types";
import { StatusPill } from "./StatusPill";

export function JobsPage() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    const load = () => getJSON<Job[]>("/api/jobs").then(setJobs).catch(() => setJobs([]));
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  if (!jobs) return <div className="page muted">Loading...</div>;
  if (!jobs.length) return <div className="page muted">Wala pang na-edit. Mag-upload sa Upload tab.</div>;
  return (
    <div className="page">
      <h2>Reports</h2>
      {jobs.map((j) => {
        const done = j.tasks.filter((t) => t.status !== "queued" && t.status !== "running").length;
        return (
          <a key={j.id} className="card job-row" href={`#/job/${j.id}`}>
            <span className="kind">{j.kind === "video" ? "🎬" : j.kind === "montage" ? "🎞️" : "🖼️"}</span>
            <div>
              <strong>{j.originalName}</strong>
              <small>{new Date(j.createdAt).toLocaleString()} · {done}/{j.tasks.length} agents</small>
            </div>
            <StatusPill status={j.status} />
          </a>
        );
      })}
    </div>
  );
}
