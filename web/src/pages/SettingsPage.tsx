import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { APK_URL, latestMain, type LatestCommit } from "../github";

interface Health {
  version: string;
  deploy: boolean;
  claude: boolean;
  captions: boolean;
  queue: number;
}

const KEY_STORE = "agent-editor-admin-key";
const readKey = () => {
  try {
    return localStorage.getItem(KEY_STORE) ?? "";
  } catch {
    return "";
  }
};

export function SettingsPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [latest, setLatest] = useState<LatestCommit | null>(null);
  const [key, setKey] = useState(readKey);
  const [state, setState] = useState<"idle" | "sending" | "deploying" | "live">("idle");
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");

  useEffect(() => {
    getJSON<Health>("/api/health").then(setHealth).catch(() => {});
    latestMain(true).then(setLatest);
  }, []);

  // After a deploy starts, watch for the new version to come up.
  useEffect(() => {
    if (state !== "deploying") return;
    const iv = setInterval(async () => {
      const h = await getJSON<Health>("/api/health").catch(() => null);
      if (h && h.version !== from) {
        setHealth(h);
        setState("live");
      }
    }, 8000);
    return () => clearInterval(iv);
  }, [state, from]);

  async function deploy() {
    setError("");
    setState("sending");
    try {
      localStorage.setItem(KEY_STORE, key);
    } catch {
      /* private mode */
    }
    try {
      const r = await fetch("/api/admin/deploy", { method: "POST", headers: { "x-admin-key": key } });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ?? `Error ${r.status}`);
      setFrom(health?.version ?? "");
      setState("deploying");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  }

  const upToDate = health && latest && health.version === latest.sha;

  return (
    <div className="page settings">
      <h2>Settings</h2>

      <section className="card">
        <h3>Version</h3>
        <div className="kv"><span>Live ngayon</span><code>{health?.version ?? "…"}</code></div>
        <div className="kv">
          <span>Pinakabago sa GitHub</span>
          <code>{latest ? latest.sha : "…"}</code>
        </div>
        {latest && <small className="muted">{latest.message}</small>}
        {upToDate && <p className="ok">✓ Updated na ang site</p>}
      </section>

      <section className="card">
        <h3>🚀 Deploy</h3>
        {health && !health.deploy ? (
          <>
            <p className="muted">Kailangan munang i-set up sa Render (isang beses lang):</p>
            <ol className="steps">
              <li>Sa Render, buksan ang service na <b>tiktok-ig-video-agent</b> → <b>Settings</b> → <b>Deploy Hook</b>. Kopyahin ang URL.</li>
              <li>Punta sa <b>Environment</b> → <b>Add Environment Variable</b>:
                <br /><code>RENDER_DEPLOY_HOOK_URL</code> = yung kinopya mo
                <br /><code>ADMIN_KEY</code> = kahit anong PIN/password na gusto mo
              </li>
              <li>Save. Mag-rerestart ang site, tapos balik ka dito.</li>
            </ol>
          </>
        ) : (
          <>
            <input type="password" placeholder="Admin key (yung ADMIN_KEY sa Render)" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="primary" style={{ marginTop: 10 }} disabled={!key || state === "sending" || state === "deploying"} onClick={deploy}>
              {state === "sending" ? "Sinisimulan..." : state === "deploying" ? "Nagde-deploy... (3–6 mins)" : "Deploy latest update"}
            </button>
            {state === "deploying" && <p className="muted">Pwede mo munang iwan. Pag tapos, lalabas dito na live na.</p>}
            {state === "live" && (
              <p className="ok">
                ✓ Live na ang {health?.version}! <button className="link" onClick={() => location.reload()}>I-reload</button>
              </p>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <h3>📱 Android app</h3>
        <p className="muted">Native app na may sariling upload sa background at auto-update.</p>
        <a className="primary" href={APK_URL}>Download APK</a>
      </section>

      {health && (
        <section className="card">
          <h3>Server</h3>
          <div className="kv"><span>Nakapila na jobs</span><span>{health.queue}</span></div>
          <div className="kv"><span>Claude report</span><span>{health.claude ? "On" : "Off"}</span></div>
          <div className="kv"><span>Subtitles</span><span>{health.captions ? "On" : "Off"}</span></div>
        </section>
      )}
    </div>
  );
}
