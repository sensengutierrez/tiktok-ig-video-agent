import { useEffect, useRef, useState } from "react";
import { getJSON, uploadFile } from "../api";
import type { Options } from "../types";

const AGENTS = [
  { icon: "✂️", name: "Cutter", task: "Tanggal dead air" },
  { icon: "📐", name: "Formatter", task: "9:16 / 4:5 sizing" },
  { icon: "💬", name: "Captioner", task: "Subtitles" },
  { icon: "🎵", name: "Music/SFX", task: "Background music" },
  { icon: "🖼️", name: "Photo Enhancer", task: "Kulay at linaw" },
  { icon: "📝", name: "Reporter", task: "Report + caption" },
];

export function UploadPage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [tracks, setTracks] = useState<string[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [opts, setOpts] = useState<Options>({ aspect: "9:16", fit: "blur", removeSilence: true, captions: true, music: "" });
  const isPhoto = file?.type.startsWith("image/");

  useEffect(() => {
    getJSON<string[]>("/api/music").then(setTracks).catch(() => {});
  }, []);

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setError("");
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(f));
    setOpts((o) => ({ ...o, aspect: f.type.startsWith("image/") ? "4:5" : "9:16" }));
  }

  async function submit() {
    if (!file) return;
    setError("");
    setProgress(0);
    try {
      const job = await uploadFile(file, opts, setProgress);
      location.hash = `#/job/${job.id}`;
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
    }
  }

  const set = <K extends keyof Options>(k: K, v: Options[K]) => setOpts((o) => ({ ...o, [k]: v }));

  return (
    <div className="page">
      <input ref={input} type="file" accept="video/*,image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />

      {!file ? (
        <button className="dropzone" onClick={() => input.current?.click()}>
          <span className="big">＋</span>
          <strong>Pumili ng video o photo</strong>
          <small>Mula sa gallery o camera ng phone mo</small>
        </button>
      ) : (
        <div className="preview" onClick={() => input.current?.click()}>
          {isPhoto ? <img src={preview} alt="" /> : <video src={preview} muted playsInline controls />}
          <small>{file.name} · {(file.size / 1e6).toFixed(1)} MB · tap para palitan</small>
        </div>
      )}

      <section className="card">
        <h3>Size</h3>
        <div className="seg">
          {(["9:16", "4:5", "1:1"] as const).map((a) => (
            <button key={a} className={opts.aspect === a ? "on" : ""} onClick={() => set("aspect", a)}>
              {a === "9:16" ? "9:16 TikTok/Reels" : a === "4:5" ? "4:5 IG Feed" : "1:1"}
            </button>
          ))}
        </div>
        <div className="seg">
          <button className={opts.fit === "blur" ? "on" : ""} onClick={() => set("fit", "blur")}>Blur background</button>
          <button className={opts.fit === "crop" ? "on" : ""} onClick={() => set("fit", "crop")}>Crop to fill</button>
        </div>
        {!isPhoto && (
          <>
            <label className="toggle">
              <span>✂️ Tanggalin ang dead air</span>
              <input type="checkbox" checked={opts.removeSilence} onChange={(e) => set("removeSilence", e.target.checked)} />
            </label>
            <label className="toggle">
              <span>💬 Lagyan ng subtitles</span>
              <input type="checkbox" checked={opts.captions} onChange={(e) => set("captions", e.target.checked)} />
            </label>
            <label className="toggle">
              <span>🎵 Background music</span>
              <select value={opts.music} onChange={(e) => set("music", e.target.value)}>
                <option value="">Wala</option>
                {tracks.map((t) => (
                  <option key={t} value={t}>{t.replace(/\.\w+$/, "")}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </section>

      {error && <p className="error">{error}</p>}

      <button className="primary" disabled={!file || progress !== null} onClick={submit}>
        {progress === null ? "Ipa-edit sa mga agents" : progress < 100 ? `Uploading ${progress}%` : "Sinisimulan..."}
      </button>
      {progress !== null && <div className="bar"><div style={{ width: `${progress}%` }} /></div>}

      <section className="agents-grid">
        {AGENTS.map((a) => (
          <div key={a.name} className="agent-mini">
            <span>{a.icon}</span>
            <strong>{a.name}</strong>
            <small>{a.task}</small>
          </div>
        ))}
      </section>
    </div>
  );
}
