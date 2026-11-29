import { useEffect, useState } from "react";
import { getJSON } from "./api";
import { prefetchHQ } from "./hq/LazyHQ";
import { HQPage } from "./pages/HQPage";
import { JobPage } from "./pages/JobPage";
import { JobsPage } from "./pages/JobsPage";
import { UploadPage } from "./pages/UploadPage";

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

export function App() {
  const route = useHashRoute();
  useEffect(prefetchHQ, []);
  const version = useVersion();
  const jobMatch = route.match(/^#\/job\/([\w-]+)/);
  const tab = jobMatch || route.startsWith("#/jobs") ? "jobs" : route.startsWith("#/upload") ? "upload" : "hq";
  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">▶</span> Agent Editor
        {version && <span className="version">v {version}</span>}
      </header>
      <main>
        {/* HQ stays mounted (just hidden) so switching back to it is instant. */}
        <div hidden={tab !== "hq"}>
          <HQPage visible={tab === "hq"} />
        </div>
        {jobMatch ? <JobPage id={jobMatch[1]} /> : tab === "jobs" ? <JobsPage /> : tab === "upload" ? <UploadPage /> : null}
      </main>
      <nav className="tabbar">
        <a href="#/" className={tab === "hq" ? "active" : ""}>
          <span>🏢</span>HQ
        </a>
        <a href="#/upload" className={tab === "upload" ? "active" : ""}>
          <span>＋</span>Upload
        </a>
        <a href="#/jobs" className={tab === "jobs" ? "active" : ""}>
          <span>☰</span>Reports
        </a>
      </nav>
    </div>
  );
}
