import { useEffect, useMemo, useRef, useState } from "react";
import { getJSON } from "../api";
import type { Options } from "../types";
import { addUploads, clearFinished, removeUpload, retryUpload, useUploads, type UploadItem } from "../uploader";

const isImage = (f: File) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|webp)$/i.test(f.name);
const mb = (n: number) => (n / 1e6).toFixed(n > 1e8 ? 0 : 1) + " MB";

function Thumb({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return isImage(file) ? <img src={url} alt="" loading="lazy" /> : <video src={url + "#t=0.1"} muted playsInline preload="metadata" />;
}

export function UploadPage() {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  const [opts, setOpts] = useState<Omit<Options, "aspect"> & { videoAspect: Options["aspect"]; photoAspect: Options["aspect"] }>({
    videoAspect: "9:16", photoAspect: "4:5", fit: "blur", removeSilence: true, captions: true, music: "",
  });
  const uploads = useUploads();
  const hasVideo = picked.some((f) => !isImage(f));
  const hasPhoto = picked.some(isImage);

  useEffect(() => {
    getJSON<string[]>("/api/music").then(setTracks).catch(() => {});
  }, []);

  function add(list: FileList | null) {
    if (!list) return;
    const seen = new Set(picked.map((f) => f.name + f.size));
    setPicked((p) => [...p, ...[...list].filter((f) => !seen.has(f.name + f.size))]);
    if (input.current) input.current.value = "";
  }

  function submit() {
    const { videoAspect, photoAspect, ...rest } = opts;
    addUploads(picked, (f) => ({ ...rest, aspect: isImage(f) ? photoAspect : videoAspect }));
    setPicked([]);
  }

  const set = <K extends keyof typeof opts>(k: K, v: (typeof opts)[K]) => setOpts((o) => ({ ...o, [k]: v }));
  const total = picked.reduce((a, f) => a + f.size, 0);
  const sizeSeg = (key: "videoAspect" | "photoAspect") => (
    <div className="seg">
      {(["9:16", "4:5", "1:1"] as const).map((a) => (
        <button key={a} className={opts[key] === a ? "on" : ""} onClick={() => set(key, a)}>
          {a === "9:16" ? "9:16 TikTok/Reels" : a === "4:5" ? "4:5 IG Feed" : "1:1"}
        </button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <input ref={input} type="file" accept="video/*,image/*" multiple hidden onChange={(e) => add(e.target.files)} />

      {picked.length === 0 ? (
        <button className="dropzone" onClick={() => input.current?.click()}>
          <span className="big">＋</span>
          <strong>Pumili ng videos o photos</strong>
          <small>Pwede madami sabay. Long-press para mag-select ng marami sa gallery.</small>
        </button>
      ) : (
        <section className="picked">
          <div className="picked-grid">
            {picked.map((f, i) => (
              <div key={f.name + f.size} className="picked-item">
                <Thumb file={f} />
                <button className="x" aria-label="Alisin" onClick={() => setPicked((p) => p.filter((_, j) => j !== i))}>×</button>
                <small>{mb(f.size)}</small>
              </div>
            ))}
            <button className="picked-add" onClick={() => input.current?.click()} aria-label="Magdagdag pa">＋</button>
          </div>
          <small className="muted">{picked.length} file · {mb(total)}</small>
        </section>
      )}

      {picked.length > 0 && (
        <section className="card">
          {hasVideo && (
            <>
              <h3>Video size</h3>
              {sizeSeg("videoAspect")}
            </>
          )}
          {hasPhoto && (
            <>
              <h3>Photo size</h3>
              {sizeSeg("photoAspect")}
            </>
          )}
          <div className="seg">
            <button className={opts.fit === "blur" ? "on" : ""} onClick={() => set("fit", "blur")}>Blur background</button>
            <button className={opts.fit === "crop" ? "on" : ""} onClick={() => set("fit", "crop")}>Crop to fill</button>
          </div>
          {hasVideo && (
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
      )}

      {picked.length > 0 && (
        <button className="primary" onClick={submit}>
          Ipa-edit sa mga agents ({picked.length})
        </button>
      )}

      {uploads.length > 0 && <UploadList items={uploads} />}
    </div>
  );
}

const LABEL: Record<UploadItem["status"], string> = {
  waiting: "Nakapila",
  uploading: "Ina-upload",
  processing: "Na-upload ✓",
  error: "Hindi na-upload",
};

function UploadList({ items }: { items: UploadItem[] }) {
  const finished = items.filter((i) => i.status === "processing").length;
  return (
    <section className="card uploads">
      <div className="uploads-head">
        <h3>Uploads</h3>
        {finished > 0 && <button className="link" onClick={clearFinished}>Linisin</button>}
      </div>
      {items.map((i) => (
        <div key={i.key} className={`upload-row ${i.status}`}>
          <div className="upload-thumb"><Thumb file={i.file} /></div>
          <div className="upload-info">
            <strong>{i.file.name}</strong>
            <small>
              {LABEL[i.status]}
              {i.status === "uploading" && ` ${Math.round(i.progress * 100)}% · ${mb(i.file.size)}`}
              {i.note && ` · ${i.note}`}
              {i.error && ` · ${i.error}`}
            </small>
            {(i.status === "uploading" || i.status === "waiting") && (
              <div className="bar"><div style={{ width: `${i.progress * 100}%` }} /></div>
            )}
          </div>
          {i.status === "processing" && i.jobId && <a className="chip" href={`#/job/${i.jobId}`}>Tingnan</a>}
          {i.status === "error" && <button className="chip" onClick={() => retryUpload(i.key)}>Ulitin</button>}
          {(i.status === "error" || i.status === "waiting") && (
            <button className="x-inline" aria-label="Alisin" onClick={() => removeUpload(i.key)}>×</button>
          )}
        </div>
      ))}
    </section>
  );
}
