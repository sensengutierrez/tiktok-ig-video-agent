import { useEffect, useState } from "react";
import { getJSON } from "./api";
import { prefetchHQ } from "./hq/LazyHQ";
import { HQPage } from "./pages/HQPage";
import { JobPage } from "./pages/JobPage";
import { JobsPage } from "./pages/JobsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { GalleryPage } from "./pages/GalleryPage";
import { UploadPage } from "./pages/UploadPage";
import { latestMain } from "./github";
import { useUploads } from "./uploader";

function useHashRoute() {
  const [hash, setHash] = useState(location.hash || "#/");
  useEffect(() => {
    const on = () => setHash(location.hash || "#/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function useVersion() {
  const [v, setV] = useState("");
  useEffect(() => {
    getJSON<{ version?: string }>("/api/health").then((h) => setV(h.version ?? "")).catch(() => {});
  }, []);
  return v;
}

/** ?embed=1 shows only the HQ, for the Android app's HQ tab. */
const EMBED = new URLSearchParams(location.search).has("embed");

export function App() {
  if (EMBED) return <HQPage visible embed />;
  return <FullApp />;
}

function FullApp() {
  const route = useHashRoute();
  useEffect(prefetchHQ, []);
  const version = useVersion();
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (!version || version === "dev") return;
    latestMain().then((c) => setNewer(Boolean(c && c.sha !== version)));
  }, [version]);
  const uploading = useUploads().filter((u) => u.status === "waiting" || u.status === "uploading").length;
  const jobMatch = route.match(/^#\/job\/([\w-]+)/);
  const tab =
    jobMatch || route.startsWith("#/jobs") ? "jobs"
    : route.startsWith("#/upload") ? "upload"
    : route.startsWith("#/gallery") ? "gallery"
    : route.startsWith("#/settings") ? "settings"
    : "hq";
  return (
    <div className="app">
      <header className="topbar">
        <img className="logo" src="/icon.svg" alt="" /> Agent Editor
        {version && <span className="version">v {version}</span>}
      </header>
      {newer && tab !== "settings" && (
        <a className="update-banner" href="#/settings">
          <span>May bagong update na hindi pa live</span>
          <strong>Deploy →</strong>
        </a>
      )}
      <main>
        {/* HQ stays mounted (just hidden) so switching back to it is instant. */}
        <div hidden={tab !== "hq"}>
          <HQPage visible={tab === "hq"} />
        </div>
        {jobMatch ? <JobPage id={jobMatch[1]} /> : tab === "jobs" ? <JobsPage /> : tab === "upload" ? <UploadPage /> : tab === "gallery" ? <GalleryPage /> : tab === "settings" ? <SettingsPage /> : null}
      </main>
      <nav className="tabbar">
        <a href="#/" className={tab === "hq" ? "active" : ""}>
          <span>🏢</span>HQ
        </a>
        <a href="#/upload" className={tab === "upload" ? "active" : ""}>
          <span>＋</span>Upload
          {uploading > 0 && <b className="upload-badge">{uploading}</b>}
        </a>
        <a href="#/gallery" className={tab === "gallery" ? "active" : ""}>
          <span>🖼️</span>Gallery
        </a>
        <a href="#/jobs" className={tab === "jobs" ? "active" : ""}>
          <span>☰</span>Reports
        </a>
        <a href="#/settings" className={tab === "settings" ? "active" : ""}>
          <span>⚙️</span>Settings
        </a>
      </nav>
    </div>
  );
}
