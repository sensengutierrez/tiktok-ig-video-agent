export const REPO = "sensengutierrez/tiktok-ig-video-agent";
export const APK_URL = `https://github.com/${REPO}/releases/download/apk-latest/agent-editor.apk`;

export interface LatestCommit {
  sha: string;
  message: string;
  date: string;
}

let cached: Promise<LatestCommit | null> | null = null;

/** Newest commit on main (what a deploy would ship). Public API, no token needed. */
export function latestMain(force = false): Promise<LatestCommit | null> {
  if (!cached || force) {
    cached = fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => (c ? { sha: String(c.sha).slice(0, 7), message: String(c.commit.message).split("\n")[0], date: c.commit.committer.date } : null))
      .catch(() => null);
  }
  return cached;
}
