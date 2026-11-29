import { useEffect, useMemo, useRef, useState } from "react";
import { getJSON } from "../api";
import { bpmOf, isMine, trackTitle } from "../music";
import type { Options, Rotation, Transition } from "../types";
import { addMontage, addUploads, clearFinished, removeUpload, retryUpload, useUploads, type UploadItem } from "../uploader";

const isImage = (f: File) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|webp)$/i.test(f.name);
const mb = (n: number) => (n / 1e6).toFixed(n > 1e8 ? 0 : 1) + " MB";

function Thumb({ file, rotate = 0 }: { file: File; rotate?: Rotation }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const style = rotate ? { transform: `rotate(${rotate}deg)` } : undefined;
  return isImage(file) ? (
    <img src={url} alt="" loading="lazy" style={style} />
  ) : (
    <video src={url + "#t=0.1"} muted playsInline preload="metadata" style={style} />
  );
}

const fileKey = (f: File) => f.name + f.size;

const TRANSITIONS: [Transition, string][] = [
  ["mix", "✨ Mix (iba-iba)"],
  ["zoom", "💥 Zoom punch"],
  ["flash", "⚡ Flash"],
  ["whip", "💨 Whip pan"],
  ["glitch", "📺 Glitch"],
  ["fade", "🌙 Fade"],
];

/** Pick background music: listen first, or add your own from the phone. */
function MusicPicker({ tracks, value, onChange, onAdded }: { tracks: string[]; value: string; onChange: (t: string) => void; onAdded: (t: string) => void }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => () => audio.current?.pause(), []);
  function play(t: string) {
    audio.current?.pause();
    if (playing === t) return setPlaying("");
    const a = new Audio(`/api/music/play?name=${encodeURIComponent(t)}`);
    a.onended = () => setPlaying("");
    void a.play();
    audio.current = a;
    setPlaying(t);
  }
  async function add(f: File | undefined) {
    if (!f) return;
    setBusy("Ina-upload ang music...");
    try {
      const r = await fetch(`/api/music/${encodeURIComponent(f.name)}`, { method: "PUT", body: f });
      const body = (await r.json()) as { track?: string; error?: string };
      if (!r.ok || !body.track) throw new Error(body.error ?? `Error ${r.status}`);
      onAdded(body.track);
      setBusy("");
    } catch (e) {
      setBusy((e as Error).message);
    }
    if (file.current) file.current.value = "";
  }
  return (
    <div className="music-picker">
      <input ref={file} type="file" accept="audio/*" hidden onChange={(e) => add(e.target.files?.[0])} />
      <button className={`track${value === "" ? " on" : ""}`} onClick={() => onChange("")}>
        <span className="t">Walang music</span>
      </button>
      {tracks.map((t) => (
        <div key={t} className={`track${value === t ? " on" : ""}`}>
          <button className="play" aria-label="Pakinggan" onClick={() => play(t)}>{playing === t ? "⏸" : "▶"}</button>
          <button className="t" onClick={() => onChange(t)}>
            {trackTitle(t)}
            <small>{isMine(t) ? "Sarili mong music" : bpmOf(t) ? `${bpmOf(t)} BPM · sabay sa beat ang cuts` : ""}</small>
          </button>
        </div>
      ))}
      <button className="track add" onClick={() => file.current?.click()}>＋ Sariling music mula sa phone</button>
      {busy && <small className="muted">{busy}</small>}
    </div>
  );
}

export function UploadPage() {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  const [opts, setOpts] = useState<Omit<Options, "aspect" | "rotate"> & { videoAspect: Options["aspect"]; photoAspect: Options["aspect"] }>({
    videoAspect: "9:16", photoAspect: "4:5", fit: "blur", removeSilence: true, captions: true, music: "",
    muteOriginal: false, transition: "mix",
  });
  const [turns, setTurns] = useState<Record<string, Rotation>>({});
  const turn = (f: File) => setTurns((r) => ({ ...r, [fileKey(f)]: ((((r[fileKey(f)] ?? 0) + 90) % 360) as Rotation) }));
  const [combine, setCombine] = useState(false);
  const uploads = useUploads();
  const together = combine && picked.length >= 2;
  const hasVideo = picked.some((f) => !isImage(f));
  const hasPhoto = picked.some(isImage) && !together;

  useEffect(() => {
    getJSON<string[]>("/api/music").then(setTracks).catch(() => {});
  }, []);

  function add(list: FileList | null) {
    if (!list) return;
    const seen = new Set(picked.map(fileKey));
    setPicked((p) => [...p, ...[...list].filter((f) => !seen.has(fileKey(f)))]);
    if (input.current) input.current.value = "";
  }

  function submit() {
    const { videoAspect, photoAspect, ...rest } = opts;
    const rotate = (f: File) => turns[fileKey(f)] ?? 0;
    if (together) addMontage(picked, (f) => ({ ...rest, aspect: videoAspect, removeSilence: false, captions: false, rotate: rotate(f) }));
    else addUploads(picked, (f) => ({ ...rest, aspect: isImage(f) ? photoAspect : videoAspect, rotate: rotate(f) }));
    setPicked([]);
    setTurns({});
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
              <div key={fileKey(f)} className="picked-item">
                <Thumb file={f} rotate={turns[fileKey(f)]} />
                <button className="x" aria-label="Alisin" onClick={() => setPicked((p) => p.filter((_, j) => j !== i))}>×</button>
                <button className={`turn${turns[fileKey(f)] ? " on" : ""}`} aria-label="Iikot" onClick={() => turn(f)}>⟳</button>
                {together && <b className="order">{i + 1}</b>}
                <small>{mb(f.size)}</small>
              </div>
            ))}
            <button className="picked-add" onClick={() => input.current?.click()} aria-label="Magdagdag pa">＋</button>
          </div>
          <small className="muted">
            {picked.length} file · {mb(total)} · Kusang inaayos ang ikot ng photos. Kung patagilid pa rin, i-tap ang ⟳.
          </small>
        </section>
      )}

      {picked.length >= 2 && (
        <section className="card combine">
          <div className="seg">
            <button className={!together ? "on" : ""} onClick={() => setCombine(false)}>Isa-isang i-edit</button>
            <button className={together ? "on" : ""} onClick={() => setCombine(true)}>🎞️ Pagsamahin sa isang video</button>
          </div>
          <small className="muted">
            {together
              ? `Gagawing isang video ang ${picked.length} files, sunod-sunod ayon sa pagkakapili. Ang photos ay 3 segundo bawat isa na may slow zoom, at may trending transitions sa bawat cut.`
              : `Bawat file ay may sariling edit.`}
          </small>
        </section>
      )}

      {picked.length > 0 && (
        <section className="card">
          {(hasVideo || together) && (
            <>
              <h3>{together ? "Size ng video" : "Video size"}</h3>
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
          {together && (
            <>
              <h3>Transition</h3>
              <div className="seg wrap">
                {TRANSITIONS.map(([v, label]) => (
                  <button key={v} className={opts.transition === v ? "on" : ""} onClick={() => set("transition", v)}>{label}</button>
                ))}
              </div>
            </>
          )}
          {hasVideo && !together && (
            <>
              <label className="toggle">
                <span>✂️ Tanggalin ang dead air</span>
                <input type="checkbox" checked={opts.removeSilence} onChange={(e) => set("removeSilence", e.target.checked)} />
              </label>
              <label className="toggle">
                <span>💬 Lagyan ng subtitles</span>
                <input type="checkbox" checked={opts.captions} onChange={(e) => set("captions", e.target.checked)} />
              </label>
            </>
          )}
          {(hasVideo || together) && (
            <>
              <label className="toggle">
                <span>🔇 Tanggalin ang original na sound</span>
                <input type="checkbox" checked={opts.muteOriginal} onChange={(e) => set("muteOriginal", e.target.checked)} />
              </label>
              <h3>🎵 Background music</h3>
              <MusicPicker
                tracks={tracks}
                value={opts.music}
                onChange={(t) => set("music", t)}
                onAdded={(t) => {
                  setTracks((l) => (l.includes(t) ? l : [...l, t]));
                  set("music", t);
                }}
              />
            </>
          )}
        </section>
      )}

      {picked.length > 0 && (
        <button className="primary" onClick={submit}>
          {together ? `Gawing isang video (${picked.length})` : `Ipa-edit sa mga agents (${picked.length})`}
        </button>
      )}

      {uploads.length > 0 && <UploadList items={uploads} />}
    </div>
  );
}

const LABEL: Record<UploadItem["status"], string> = {
  waiting: "Nakapila",
  uploading: "Ina-upload",
  held: "Na-upload, hinihintay ang iba",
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
          <div className="upload-thumb"><Thumb file={i.file} rotate={i.options.rotate} /></div>
          <div className="upload-info">
            <strong>{i.group && "🎞️ "}{i.file.name}</strong>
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
