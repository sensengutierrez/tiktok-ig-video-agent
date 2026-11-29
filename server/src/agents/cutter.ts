import path from "node:path";
import { ENCODE, ffmpeg, probe, run } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

export interface Segment {
  start: number;
  end: number;
}

/** Parse ffmpeg silencedetect output into silent ranges. */
export function parseSilences(stderr: string, duration: number): Segment[] {
  const out: Segment[] = [];
  let start: number | null = null;
  for (const line of stderr.split("\n")) {
    const s = line.match(/silence_start: (-?[\d.]+)/);
    if (s) start = Math.max(0, Number(s[1]));
    const e = line.match(/silence_end: ([\d.]+)/);
    if (e && start !== null) {
      out.push({ start, end: Number(e[1]) });
      start = null;
    }
  }
  if (start !== null) out.push({ start, end: duration });
  return out;
}

/** Turn silent ranges into the parts to keep, leaving a little padding so cuts don't feel abrupt. */
export function keepSegments(silences: Segment[], duration: number, pad = 0.15, minKeep = 0.2): Segment[] {
  const keep: Segment[] = [];
  let cursor = 0;
  for (const s of silences) {
    const end = Math.min(duration, s.start + pad);
    if (end - cursor >= minKeep) keep.push({ start: cursor, end });
    cursor = Math.max(cursor, s.end - pad);
  }
  if (duration - cursor >= minKeep) keep.push({ start: cursor, end: duration });
  return keep;
}

export const cutter: Agent = {
  id: "cutter",
  title: "Cutter",
  task: "Tanggalin ang dead air at mahahabang pause",
  appliesTo: ["video"],
  async run(ctx): Promise<AgentResult> {
    if (!ctx.job.options.removeSilence) return { status: "skipped", summary: "Naka-off sa options." };
    const info = await probe(ctx.inputPath);
    if (!info.hasAudio) return { status: "skipped", summary: "Walang audio, walang silence na matatanggal." };

    const det = await run("ffmpeg", [
      "-hide_banner", "-i", ctx.inputPath, "-af", "silencedetect=noise=-32dB:d=0.6", "-f", "null", "-",
    ]);
    const silences = parseSilences(det.stderr, info.duration);
    const keep = keepSegments(silences, info.duration);
    const kept = keep.reduce((a, s) => a + (s.end - s.start), 0);
    const removed = info.duration - kept;
    ctx.log(`Found ${silences.length} silent gaps, keeping ${keep.length} segments`);

    if (removed < 0.5 || keep.length === 0) {
      return {
        status: "skipped",
        summary: "Walang mahabang pause na kailangang tanggalin.",
        metrics: { silentGaps: silences.length, originalSec: round(info.duration) },
      };
    }

    const expr = keep.map((s) => `between(t,${s.start.toFixed(3)},${s.end.toFixed(3)})`).join("+");
    const out = path.join(ctx.workDir, "01-cut.mp4");
    await ffmpeg([
      "-i", ctx.inputPath,
      "-vf", `select='${expr}',setpts=N/FRAME_RATE/TB`,
      "-af", `aselect='${expr}',asetpts=N/SR/TB`,
      ...ENCODE, out,
    ], { duration: kept, onProgress: ctx.progress });
    return {
      status: "done",
      outputPath: out,
      summary: `Natanggal ang ${round(removed)}s na dead air (${silences.length} pause).`,
      metrics: {
        originalSec: round(info.duration),
        finalSec: round(kept),
        removedSec: round(removed),
        cuts: silences.length,
      },
    };
  },
};

const round = (n: number) => Math.round(n * 10) / 10;
