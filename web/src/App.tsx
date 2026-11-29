import { useEffect, useState } from "react";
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

export function App() {
  const route = useHashRoute();
  const jobMatch = route.match(/^#\/job\/([\w-]+)/);
  const tab = route.startsWith("#/jobs") || jobMatch ? "jobs" : "edit";
  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">▶</span> Agent Editor
      </header>
      <main>{jobMatch ? <JobPage id={jobMatch[1]} /> : tab === "jobs" ? <JobsPage /> : <UploadPage />}</main>
      <nav className="tabbar">
        <a href="#/" className={tab === "edit" ? "active" : ""}>
          <span>＋</span>Edit
        </a>
        <a href="#/jobs" className={tab === "jobs" ? "active" : ""}>
          <span>☰</span>Reports
        </a>
      </nav>
    </div>
  );
}
