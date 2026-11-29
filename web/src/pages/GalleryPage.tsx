import { useEffect, useState } from "react";
import { getJSON } from "../api";
import type { Job } from "../types";

/** Every finished edit as a grid of previews. Tap one to watch, save or share it. */
export function GalleryPage() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    const load = () => getJSON<Job[]>("/api/jobs").then(setJobs).catch(() => setJobs([]));
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);
  const done = (jobs ?? []).filter((j) => j.status !== "queued" && j.status !== "running" && j.finalOutput);
  return (
    <div className="page">
      <h2>Gallery</h2>
      <p className="muted small">
        Lahat ng tapos na edit. Pag pinindot mo ang ⬇ I-save, napupunta ito sa <b>Downloads</b> folder ng phone mo
        (sa Gallery app, nasa album na "Download").
      </p>
      {!jobs ? (
        <p className="muted">Loading...</p>
      ) : !done.length ? (
        <p className="muted">Wala pang tapos na edit. Mag-upload sa Upload tab.</p>
      ) : (
        <div className="gallery-grid">
          {done.map((j) => {
            const img = j.thumb ?? (j.kind === "photo" ? j.finalOutput : undefined);
            return (
              <a key={j.id} className="gallery-item" href={`#/job/${j.id}`}>
                {img ? <img src={img} alt="" loading="lazy" /> : <div className="ph">{j.kind === "photo" ? "🖼️" : "🎬"}</div>}
                {j.kind !== "photo" && <span className="badge">{j.kind === "montage" ? "🎞️" : "▶"}</span>}
                <small>{j.originalName}</small>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
