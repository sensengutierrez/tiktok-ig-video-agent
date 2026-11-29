import path from "node:path";
import { ENCODE, ffmpeg, frameSize, probe } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";
import { buildMontage } from "./montage.js";

/** A quarter of a size, rounded to an even number (video sizes must be even). */
const q = (n: number) => Math.round(n / 8) * 2;

/** ffmpeg filters that turn a picture by a quarter, half or three quarters (clockwise). */
export const rotateFilter = (deg = 0) =>
  deg === 90 ? "transpose=1," : deg === 180 ? "hflip,vflip," : deg === 270 ? "transpose=2," : "";

export function formatFilter(w: number, h: number, fit: "blur" | "crop", rotate = 0): string {
  const rot = rotateFilter(rotate);
  if (fit === "crop") {
    return `${rot}scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`;
  }
  return [
    `[0:v]${rot}split[a][b]`,
    // Blur a quarter-size copy and scale it back up: looks the same, a fraction of the work and memory.
    `[a]scale=${q(w)}:${q(h)}:force_original_aspect_ratio=increase,crop=${q(w)}:${q(h)},boxblur=6:2,scale=${w}:${h}[bg]`,
    `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`,
  ].join(";");
}

export const formatter: Agent = {
  id: "formatter",
  title: "Formatter",
  task: "I-format sa tamang size (9:16 para sa TikTok/Reels)",
  appliesTo: ["video", "montage"],
  async run(ctx): Promise<AgentResult> {
    if (ctx.job.kind === "montage") return buildMontage(ctx);
    const { w, h } = frameSize(ctx.job.options.aspect);
    const info = await probe(ctx.inputPath);
    const out = path.join(ctx.workDir, "02-format.mp4");
    const fit = ctx.job.options.fit;
    const vf = formatFilter(w, h, fit, ctx.job.options.rotate);
    const args =
      fit === "crop"
        ? ["-i", ctx.inputPath, "-vf", vf]
        : ["-i", ctx.inputPath, "-filter_complex", vf, "-map", "[v]", "-map", "0:a?"];
    await ffmpeg([...args, "-r", "30", ...ENCODE, out], { duration: info.duration, onProgress: ctx.progress });
    return {
      status: "done",
      outputPath: out,
      summary: `Ginawang ${w}x${h} (${ctx.job.options.aspect}, ${fit === "blur" ? "blurred background" : "crop"}).`,
      metrics: { from: `${info.width}x${info.height}`, to: `${w}x${h}`, fps: 30 },
    };
  },
};
