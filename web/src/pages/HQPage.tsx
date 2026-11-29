import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { HQ } from "../hq/LazyHQ";
import type { Job } from "../types";

const isActive = (j: Job) => j.status === "running" || j.status === "queued";

/** Full-screen HQ. Stays mounted while you switch tabs so coming back is instant. */
export function HQPage({ visible, embed = false }: { visible: boolean; embed?: boolean }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const load = () => getJSON<Job[]>("/api/jobs").then((j) => alive && setJobs(j)).catch(() => {});
    load();
    const t = setInterval(load, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [visible]);

  // Oldest running job first: that's the one the crew is on right now.
  const active = [...jobs].reverse().find(isActive);
  const queue = jobs.filter(isActive).length;
  const running = active?.tasks.find((t) => t.status === "running");

  return (
    <div className={`hq-full${embed ? " embed" : ""}`}>
      <HQ tasks={active?.tasks ?? []} active={Boolean(active)} full visible={visible} preview={active?.thumb} jobName={active?.originalName} />
      <a className="hq-status-card" href={embed ? undefined : active ? `#/job/${active.id}` : "#/jobs"}>
        <strong>{active ? `Ine-edit: ${active.originalName}` : "Walang ginagawa ang crew"}</strong>
        <small>
          {active
            ? running
              ? `${running.title} ang nagtatrabaho${queue > 1 ? ` · ${queue - 1} pa sa pila` : ""} ›`
              : "Inihahanda ang file... ›"
            : "Tennis at workout muna sila 🎾💪"}
        </small>
      </a>
      {!embed && <a className="fab" href="#/upload" aria-label="Mag-upload">＋</a>}
    </div>
  );
}
