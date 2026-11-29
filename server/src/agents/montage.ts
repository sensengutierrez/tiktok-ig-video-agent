import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { ENCODE, ffmpeg, frameSize, probe } from "../ffmpeg.js";
import type { AgentContext, AgentResult } from "../types.js";
import { formatFilter } from "./formatter.js";
import { MONTAGE_PHOTO_SCALE } from "./photo.js";

/** How long each photo stays on screen. */
export const PHOTO_SECONDS = 3;
const FADE = 0.35;
const FPS = 30;
/** Every piece gets the same video and audio settings so they can be joined without encoding again. */
const SAME = [...ENCODE, "-r", String(FPS), "-ar", "48000", "-ac", "2", "-video_track_timescale", "15360"];
const SILENCE = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];

const fades = (d: number) =>
  `fade=t=in:st=0:d=${FADE},fade=t=out:st=${Math.max(0, d - FADE).toFixed(3)}:d=${FADE}`;

/**
 * A slow zoom on a still photo (Ken Burns). Even photos zoom in, odd ones zoom out,
 * so a run of photos doesn't feel the same.
 */
export function kenBurns(i: number, w: number, h: number, seconds = PHOTO_SECONDS): string {
  const n = Math.round(seconds * FPS);
  const z = i % 2 === 0 ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`;
  return `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${w}x${h}:fps=${FPS}`;
}

async function photoPiece(src: string, prepared: boolean, i: number, w: number, h: number, out: string) {
  const sw = Math.round((w * MONTAGE_PHOTO_SCALE) / 2) * 2;
  const sh = Math.round((h * MONTAGE_PHOTO_SCALE) / 2) * 2;
  // If the Photo Enhancer couldn't prepare it, fit the original here.
  const fit = prepared ? "" : `scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},`;
  const d = PHOTO_SECONDS;
  await ffmpeg([
    "-i", src, ...SILENCE,
    "-filter_complex", `[0:v]${fit}${kenBurns(i, w, h, d)},${fades(d)},setsar=1,format=yuv420p[v]`,
    "-map", "[v]", "-map", "1:a", "-t", String(d), ...SAME, out,
  ]);
  return d;
}

async function videoPiece(src: string, fit: "blur" | "crop", w: number, h: number, out: string) {
  const info = await probe(src);
  const d = info.duration;
  const v =
    fit === "crop"
      ? `[0:v]${formatFilter(w, h, "crop")},fps=${FPS},${fades(d)}[vo]`
      : `${formatFilter(w, h, "blur")};[v]fps=${FPS},${fades(d)}[vo]`;
  const a = info.hasAudio
    ? `;[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=${FADE},afade=t=out:st=${Math.max(0, d - FADE).toFixed(3)}:d=${FADE}[ao]`
    : "";
  await ffmpeg([
    "-i", src, ...(info.hasAudio ? [] : SILENCE),
    "-filter_complex", v + a,
    "-map", "[vo]", "-map", info.hasAudio ? "[ao]" : "1:a", "-t", d.toFixed(3), ...SAME, out,
  ]);
  return d;
}

/**
 * Join every video and photo of a montage into one video, one piece at a time
 * (so memory stays the same no matter how many files), then stitch the pieces without re-encoding.
 */
export async function buildMontage(ctx: AgentContext): Promise<AgentResult> {
  const items = ctx.job.inputs ?? [];
  if (!items.length) throw new Error("Walang laman ang montage");
  const { w, h } = frameSize(ctx.job.options.aspect);
  const prepared = (ctx.shared.preparedPhotos ?? {}) as Record<number, string>;
  const pieces: string[] = [];
  let total = 0;
  let photos = 0;
  let videos = 0;
  for (const [i, it] of items.entries()) {
    const out = path.join(ctx.workDir, `piece-${String(i).padStart(2, "0")}.mp4`);
    const src = path.join(config.dataDir, it.path);
    if (it.kind === "photo") {
      total += await photoPiece(prepared[i] ?? src, Boolean(prepared[i]), i, w, h, out);
      photos++;
    } else {
      total += await videoPiece(src, ctx.job.options.fit, w, h, out);
      videos++;
    }
    pieces.push(out);
    ctx.log(`Piece ${i + 1}/${items.length}: ${it.name}`);
  }
  const list = path.join(ctx.workDir, "pieces.txt");
  fs.writeFileSync(list, pieces.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(ctx.workDir, "02-montage.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]);
  for (const p of pieces) fs.rmSync(p, { force: true });
  const parts = [videos && `${videos} video${videos > 1 ? "s" : ""}`, photos && `${photos} photo${photos > 1 ? "s" : ""}`].filter(Boolean);
  return {
    status: "done",
    outputPath: out,
    summary: `Pinagsama ang ${parts.join(" at ")} sa isang ${w}x${h} video (${total.toFixed(1)}s), may fade sa pagitan at slow zoom sa photos.`,
    metrics: { pieces: items.length, videos, photos, seconds: Number(total.toFixed(1)), to: `${w}x${h}` },
  };
}
