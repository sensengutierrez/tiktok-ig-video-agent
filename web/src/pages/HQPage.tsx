import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { HQ } from "../hq/LazyHQ";
import type { Job } from "../types";
import { StatusPill } from "./StatusPill";

const isActive = (j: Job) => j.status === "running" || j.status === "queued";

export function HQPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => getJSON<Job[]>("/api/jobs").then((j) => alive && setJobs(j)).catch(() => {});
    load();
    const t = setInterval(load, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // Oldest running job first: that's the one the crew is on right now.
  const active = [...jobs].reverse().find(isActive);
  const queue = jobs.filter(isActive).length;
  const latest = jobs.find((j) => !isActive(j));
  const running = active?.tasks.find((t) => t.status === "running");

  return (
    <div className="page wide">
      <div className="hq-status">
        <div>
          <strong>{active ? `Ine-edit: ${active.originalName}` : "Walang ginagawa ang crew"}</strong>
          <div className="muted" style={{ fontSize: 13 }}>
            {active
              ? running
                ? `${running.title} ang nagtatrabaho ngayon${queue > 1 ? ` · ${queue - 1} pa sa pila` : ""}`
                : "Inihahanda ang file..."
              : "Nag-te-tennis at nagwo-workout muna sila 🎾💪"}
          </div>
        </div>
        {active && <a href={`#/job/${active.id}`} className="pill running">Tingnan</a>}
      </div>

      <HQ tasks={active?.tasks ?? []} active={Boolean(active)} />

      <a className="primary" href="#/upload">＋ Mag-upload ng video o photo</a>

      {latest && (
        <a className="card job-row" href={`#/job/${latest.id}`}>
          <span className="kind">{latest.kind === "video" ? "🎬" : "🖼️"}</span>
          <div>
            <strong>{latest.originalName}</strong>
            <small>Huling natapos · tingnan ang report</small>
          </div>
          <StatusPill status={latest.status} />
        </a>
      )}
    </div>
  );
}
