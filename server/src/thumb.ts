import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ffmpeg, probe } from "./ffmpeg.js";

const isImage = (f: string) => /\.(jpe?g|png|webp|gif|heic|heif|avif|tiff?)$/i.test(f);

/** A small (360 px wide) JPEG of a photo or of a frame early in a video. */
export async function makeThumb(src: string, out: string): Promise<void> {
  if (isImage(src)) {
    await sharp(src, { limitInputPixels: 120_000_000 }).rotate().resize(360, 640, { fit: "inside" }).jpeg({ quality: 72 }).toFile(out);
    return;
  }
  const { duration } = await probe(src);
  const at = Math.min(1, duration / 3);
  await ffmpeg(["-ss", at.toFixed(2), "-i", src, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", out]);
}

/** Replace the job's preview with one of this file. Returns the new file's path, or null if it failed. */
export async function refreshThumb(workDir: string, src: string, n: number): Promise<string | null> {
  const out = path.join(workDir, `thumb-${n}.jpg`);
  try {
    await makeThumb(src, out);
  } catch {
    return null;
  }
  for (const f of fs.readdirSync(workDir)) if (/^thumb-\d+\.jpg$/.test(f) && f !== path.basename(out)) fs.rmSync(path.join(workDir, f), { force: true });
  return out;
}
