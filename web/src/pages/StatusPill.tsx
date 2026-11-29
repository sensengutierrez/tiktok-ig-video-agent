const LABEL: Record<string, string> = {
  queued: "Naghihintay",
  running: "Ginagawa",
  done: "Tapos",
  skipped: "Skipped",
  failed: "May error",
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${status}`}>{LABEL[status] ?? status}</span>;
}
