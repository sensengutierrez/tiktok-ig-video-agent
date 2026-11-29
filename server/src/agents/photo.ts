import path from "node:path";
import sharp from "sharp";
import { config } from "../config.js";
import { frameSize } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

// Low memory for the 512 MB free server: one image at a time, no cache.
sharp.concurrency(1);
sharp.cache(false);

/** Enhance one photo and fit it into w x h (blurred background or crop). */
export async function enhancePhoto(
  input: string, out: string, w: number, h: number, fit: "blur" | "crop",
  /** Plain baseline JPEG: ffmpeg can't read mozjpeg's output. */
  forVideo = false,
  /** Extra clockwise turn chosen by hand, after the photo's own orientation is applied. */
  turn = 0,
): Promise<void> {
  // Shrink big phone photos (12–50 MP) once, then do everything on the small copy.
  // .rotate() with no angle stands the photo up the way the camera saw it (EXIF orientation).
  let src = await sharp(input, { limitInputPixels: 120_000_000 })
    .rotate()
    .resize(w * 2, h * 2, { fit: "inside", withoutEnlargement: true })
    .toBuffer();
  if (turn) src = await sharp(src).rotate(turn).toBuffer();
  let img = sharp(src);
  if (fit === "crop") {
    img = img.resize(w, h, { fit: "cover", position: sharp.strategy.attention });
  } else {
    const bg = await sharp(src).resize(w, h, { fit: "cover" }).blur(30).toBuffer();
    const fg = await sharp(src).resize(w, h, { fit: "inside" }).toBuffer();
    img = sharp(bg).composite([{ input: fg, gravity: "center" }]);
  }
  await img
    .normalise({ lower: 1, upper: 99 })
    .modulate({ saturation: 1.12, brightness: 1.02 })
    .sharpen({ sigma: 0.8 })
    .jpeg(forVideo ? { quality: 92 } : { quality: 90, mozjpeg: true })
    .toFile(out);
}

/** Montage photos are made a bit bigger than the video so the slow zoom stays sharp. */
export const MONTAGE_PHOTO_SCALE = 1.5;

export const photo: Agent = {
  id: "photo",
  title: "Photo Enhancer",
  task: "I-enhance ang kulay, linaw, at i-crop para sa IG/TikTok",
  appliesTo: ["photo", "montage"],
  async run(ctx): Promise<AgentResult> {
    const { w, h } = frameSize(ctx.job.options.aspect);
    const fit = ctx.job.options.fit;

    if (ctx.job.kind === "montage") {
      const photos = (ctx.job.inputs ?? []).map((it, i) => ({ it, i })).filter((x) => x.it.kind === "photo");
      if (!photos.length) return { status: "skipped", summary: "Walang photo sa montage, videos lang." };
      const prepared: Record<number, string> = {};
      const sw = Math.round((w * MONTAGE_PHOTO_SCALE) / 2) * 2;
      const sh = Math.round((h * MONTAGE_PHOTO_SCALE) / 2) * 2;
      for (const { it, i } of photos) {
        const out = path.join(ctx.workDir, `photo-${String(i).padStart(2, "0")}.jpg`);
        await enhancePhoto(path.join(config.dataDir, it.path), out, sw, sh, fit, true, it.rotate ?? 0);
        prepared[i] = out;
        ctx.log(`Na-enhance: ${it.name}`);
        ctx.progress((photos.findIndex((x) => x.i === i) + 1) / photos.length);
      }
      ctx.shared.preparedPhotos = prepared;
      return {
        status: "done",
        summary: `Na-enhance ang ${photos.length} photo${photos.length > 1 ? "s" : ""} para sa montage.`,
        metrics: { photos: photos.length },
      };
    }

    const meta = await sharp(ctx.inputPath).metadata();
    const out = path.join(ctx.workDir, "01-photo.jpg");
    await enhancePhoto(ctx.inputPath, out, w, h, fit, false, ctx.job.options.rotate);
    const turned = ctx.job.options.rotate ? `, inikot ng ${ctx.job.options.rotate}°` : "";
    return {
      status: "done",
      outputPath: out,
      summary: `Na-enhance (auto-levels, +saturation, sharpen) at ginawang ${w}x${h}${turned}.`,
      metrics: { from: `${meta.width}x${meta.height}`, to: `${w}x${h}` },
    };
  },
};
