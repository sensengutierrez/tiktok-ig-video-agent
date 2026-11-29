import { lazy, Suspense } from "react";
import type { AgentTask } from "../types";

// three.js is big, so the 3D HQ loads in its own chunk only when it's on screen.
const HQ3D = lazy(() => import("./HQ3D").then((m) => ({ default: m.HQ3D })));

export function HQ(props: { tasks: AgentTask[]; active: boolean }) {
  return (
    <Suspense fallback={<div className="hq3d-stage hq-loading">Binubuksan ang HQ...</div>}>
      <HQ3D {...props} />
    </Suspense>
  );
}
