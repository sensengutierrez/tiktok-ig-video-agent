import { useEffect, useRef, useState } from "react";
import type { AgentTask } from "../types";

/**
 * How far along each agent is, 0..100.
 * Agents that run ffmpeg report real progress; the rest (e.g. the Reporter) get a smooth estimate
 * from how long they've been working, so their percent still moves and never says 100% too early.
 */
export function useTaskPercents(tasks: AgentTask[]): Record<string, number> {
  const started = useRef<Record<string, number>>({});
  const [, tick] = useState(0);
  const anyRunning = tasks.some((t) => t.status === "running");
  useEffect(() => {
    if (!anyRunning) return;
    const iv = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(iv);
  }, [anyRunning]);

  const now = Date.now();
  const out: Record<string, number> = {};
  for (const t of tasks) {
    if (t.status === "running") started.current[t.agent] ??= now;
    else delete started.current[t.agent];
    out[t.agent] =
      t.status === "done" || t.status === "skipped" ? 100
      : t.status === "queued" ? 0
      : t.status === "failed" ? Math.round((t.progress ?? 0) * 100)
      : typeof t.progress === "number" ? Math.round(t.progress * 100)
      : Math.round(95 * (1 - Math.exp(-(now - started.current[t.agent]) / 15000)));
  }
  return out;
}

/** The whole job's percent: every agent counts the same; skipped agents don't count. */
export function overallPercent(tasks: AgentTask[], pct: Record<string, number>): number {
  const counted = tasks.filter((t) => t.status !== "skipped");
  if (!counted.length) return 0;
  return Math.round(counted.reduce((s, t) => s + (pct[t.agent] ?? 0), 0) / counted.length);
}
