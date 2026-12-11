import { useEffect, useState } from "react";
import { getJSON } from "../api";
import type { AgentTask, Job } from "../types";
import { HQ } from "../hq/LazyHQ";
import { StatusPill } from "./StatusPill";

const ICON: Record<string, string> = {
  cutter: "✂️", formatter: "📐", captioner: "💬", music: "🎵", photo: "🖼️", reporter: "📝",
};

export function JobPage({ id }: { id: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const j = await getJSON<Job>(`/api/jobs/${id}`);
        setJob(j);
        if (j.status === "queued" || j.status === "running") timer = setTimeout(load, 1500);
      } catch (e) {
        setError((e as Error).message);
      }
    };
    load();
    return () => clearTimeout(timer);
  }, [id]);

  if (error) return <div className="page error">{error}</div>;
  if (!job) return <div className="page muted">Loading...</div>;

  const finished = job.tasks.filter((t) => !["queued", "running"].includes(t.status)).length;
  const pct = Math.round((finished / job.tasks.length) * 100);
  const busy = job.status === "queued" || job.status === "running";

  return (
    <div className="page">
      <a href="#/jobs" className="back">‹ Reports</a>
      <div className="job-head">
        <h2>{job.originalName}</h2>
        <StatusPill status={job.status} />
      </div>
      <div className="bar"><div style={{ width: `${pct}%` }} /></div>
      <small className="muted">{finished} sa {job.tasks.length} agents tapos</small>

      {busy && <div className="hq-embed"><HQ tasks={job.tasks} active preview={job.thumb} jobName={job.originalName} /></div>}
      {!busy && job.finalOutput && <Result job={job} />}

      <h3 className="section">Task ng bawat agent</h3>
      <ol className="timeline">
        {job.tasks.map((t) => <AgentCard key={t.agent} t={t} kind={job.kind} />)}
      </ol>
    </div>
  );
}

function Result({ job }: { job: Job }) {
  const url = job.finalOutput!;
  // Phones refuse file names with characters like : / * ? in them.
  const base = job.originalName.replace(/\.\w+$/, "").replace(/[^\p{L}\p{N} ._,()-]+/gu, " ").replace(/\s+/g, " ").trim();
  const name = `${base || "edit"}-edited.${job.kind !== "photo" ? "mp4" : "jpg"}`;
  const [copied, setCopied] = useState(false);

  // Inside the Android app, downloads and the share sheet don't work in the WebView,
  // so open the file in the phone's browser instead, where Save works.
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { Browser?: { open: (o: { url: string }) => Promise<void> } } } }).Capacitor;
  const inApp = Boolean(cap?.isNativePlatform?.());
  const downloadUrl = `${location.origin}${url}?download=1&name=${encodeURIComponent(name)}`;
  async function saveInApp() {
    if (cap?.Plugins?.Browser) await cap.Plugins.Browser.open({ url: downloadUrl });
    else window.open(downloadUrl, "_blank");
  }

  async function share() {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: job.report ? `${job.report.caption}\n${job.report.hashtags.join(" ")}` : undefined });
    } else {
      window.open(url, "_blank");
    }
  }

  async function copy() {
    if (!job.report) return;
    await navigator.clipboard.writeText(`${job.report.caption}\n\n${job.report.hashtags.join(" ")}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="card result">
      {job.kind !== "photo" ? <video src={url} controls playsInline /> : <img src={url} alt="edited" />}
      <div className="row">
        {inApp ? (
          <button className="primary" onClick={saveInApp}>⬇ I-save</button>
        ) : (
          <a className="primary" href={url} download={name}>⬇ I-save</a>
        )}
        <button className="primary alt" onClick={inApp ? saveInApp : share}>↗ Share sa TikTok/IG</button>
      </div>
      <p className="small muted">⚠ I-save agad: nabubura ang files sa libreng server pag nag-restart ito. Sa Android app, kusa na itong nase-save sa Gallery.</p>
      {job.report && (
        <div className="report">
          <h3>Report</h3>
          <p>{job.report.summary}</p>
          <div className="caption-box">
            <p>{job.report.caption}</p>
            <p className="tags">{job.report.hashtags.join(" ")}</p>
            <button onClick={copy}>{copied ? "Na-copy ✓" : "Copy caption"}</button>
          </div>
          <small className="muted">Gawa ng {job.report.generatedBy === "claude" ? "Claude" : "rules"}</small>
        </div>
      )}
    </section>
  );
}

function AgentCard({ t, kind }: { t: AgentTask; kind: Job["kind"] }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`agent ${t.status}`}>
      <div className="agent-icon">{ICON[t.agent] ?? "•"}</div>
      <div className="agent-body">
        <div className="agent-top">
          <strong>{t.title}</strong>
          <StatusPill status={t.status} />
        </div>
        <small className="muted">Task: {t.task}</small>
        {t.summary && <p>{t.summary}</p>}
        {t.metrics && (
          <div className="chips">
            {Object.entries(t.metrics).map(([k, v]) => <span key={k} className="chip">{k}: {v}</span>)}
          </div>
        )}
        {t.error && <pre className="error">{t.error}</pre>}
        <div className="agent-foot">
          {t.durationMs !== undefined && <small className="muted">{(t.durationMs / 1000).toFixed(1)}s</small>}
          {t.output && (
            <a href={t.output} target="_blank" rel="noreferrer">Tingnan ang output ng {kind !== "photo" ? "video" : "photo"}</a>
          )}
          {t.logs.length > 0 && <button className="link" onClick={() => setOpen(!open)}>{open ? "Itago logs" : "Logs"}</button>}
        </div>
        {open && <pre className="logs">{t.logs.join("\n")}</pre>}
      </div>
    </li>
  );
}
