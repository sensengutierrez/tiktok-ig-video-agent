import path from "node:path";
import sharp from "sharp";
import { frameSize } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

export const photo: Agent = {
  id: "photo",
  title: "Photo Enhancer",
  task: "I-enhance ang kulay, linaw, at i-crop para sa IG/TikTok",
  appliesTo: ["photo"],
  async run(ctx): Promise<AgentResult> {
    const { w, h } = frameSize(ctx.job.options.aspect);
    const meta = await sharp(ctx.inputPath).metadata();
    const out = path.join(ctx.workDir, "01-photo.jpg");
    let img = sharp(ctx.inputPath).rotate();
    if (ctx.job.options.fit === "crop") {
      img = img.resize(w, h, { fit: "cover", position: sharp.strategy.attention });
    } else {
      const bg = await sharp(ctx.inputPath).rotate().resize(w, h, { fit: "cover" }).blur(30).toBuffer();
      const fg = await sharp(ctx.inputPath).rotate().resize(w, h, { fit: "inside" }).toBuffer();
      img = sharp(bg).composite([{ input: fg, gravity: "center" }]);
    }
    await img
      .normalise({ lower: 1, upper: 99 })
      .modulate({ saturation: 1.12, brightness: 1.02 })
      .sharpen({ sigma: 0.8 })
      .jpeg({ quality: 90, mozjpeg: true })
      .toFile(out);
    return {
      status: "done",
      outputPath: out,
      summary: `Na-enhance (auto-levels, +saturation, sharpen) at ginawang ${w}x${h}.`,
      metrics: { from: `${meta.width}x${meta.height}`, to: `${w}x${h}` },
    };
  },
};
