import { lazy, Suspense } from "react";
import type { HQProps } from "./HQ3D";

const load = () => import("./HQ3D");
// three.js is big, so the 3D HQ is its own chunk. Start fetching it right away in the background
// so the HQ opens instantly.
export const prefetchHQ = () => void load();
const HQ3D = lazy(() => load().then((m) => ({ default: m.HQ3D })));

export function HQ(props: HQProps) {
  return (
    <Suspense fallback={<div className={`hq3d${props.full ? " full" : ""}`}><div className="hq3d-stage hq-loading">Binubuksan ang HQ...</div></div>}>
      <HQ3D {...props} />
    </Suspense>
  );
}
