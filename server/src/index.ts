import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { z } from "zod";
import { listTracks } from "./agents/music.js";
import { config } from "./config.js";
import { planTasks, runPipeline } from "./pipeline.js";
import { getJob, jobDir, listJobs, loadJobs, saveJob } from "./store.js";
import type { Job } from "./types.js";

const OptionsSchema = z.object({
  aspect: z.enum(["9:16", "4:5", "1:1"]).default("9:16"),
  fit: z.enum(["blur", "crop"]).default("blur"),
  removeSilence: z.boolean().default(true),
  captions: z.boolean().default(true),
  music: z.string().default(""),
});

fs.mkdirSync(path.join(config.dataDir, "uploads"), { recursive: true });
loadJobs();

const upload = multer({
  dest: path.join(config.dataDir, "uploads"),
  limits: { fileSize: 1024 * 1024 * 1024 },
});

export const app = express();
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, version: config.version, claude: config.hasClaude, captions: Boolean(config.whisperBin && config.whisperModel) });
});

app.get("/api/music", async (_req, res) => res.json(await listTracks()));

app.get("/api/jobs", (_req, res) => res.json(listJobs()));

app.get("/api/jobs/:id", (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "not found" });
  res.json(job);
});

type CreateResult = { job: Job } | { error: string };

function createJob(file: Express.Multer.File | undefined, rawOptions: unknown): CreateResult {
  if (!file) return { error: "Walang file na na-upload" };
  const kind = file.mimetype.startsWith("video/") ? "video" : file.mimetype.startsWith("image/") ? "photo" : null;
  if (!kind) {
    fs.rmSync(file.path, { force: true });
    return { error: "Video o photo lang ang pwede" };
  }
  let given: Record<string, unknown>;
  try {
    given = typeof rawOptions === "string" && rawOptions ? JSON.parse(rawOptions) : {};
  } catch {
    return { error: "Invalid options" };
  }
  const parsed = OptionsSchema.safeParse(given);
  if (!parsed.success) return { error: "Invalid options" };
  const options = parsed.data;
  if (kind === "photo" && !("aspect" in given)) options.aspect = "4:5";

  const id = crypto.randomUUID().slice(0, 8);
  const ext = path.extname(file.originalname).toLowerCase() || (kind === "video" ? ".mp4" : ".jpg");
  fs.mkdirSync(jobDir(id), { recursive: true });
  const inputAbs = path.join(jobDir(id), "input" + ext);
  fs.renameSync(file.path, inputAbs);

  const job: Job = {
    id, kind, options,
    originalName: file.originalname,
    createdAt: new Date().toISOString(),
    status: "queued",
    input: path.relative(config.dataDir, inputAbs),
    tasks: [],
  };
  job.tasks = planTasks(job);
  saveJob(job);
  runPipeline(job).catch((err) => console.error("pipeline crashed", job.id, err));
  return { job };
}

app.post("/api/jobs", upload.single("file"), (req, res) => {
  const r = createJob(req.file, req.body?.options);
  if ("error" in r) return res.status(400).json({ error: r.error });
  res.status(201).json(r.job);
});

// PWA share target: "Share" a video/photo from the phone gallery straight into the app.
app.post("/share", upload.single("file"), (req, res) => {
  const r = createJob(req.file, "");
  res.redirect(303, "error" in r ? "/#/" : `/#/job/${r.job.id}`);
});

// ?download=1 makes the browser save the file instead of playing it (needed inside the Android app).
app.use("/media", (req, res, next) => {
  if (req.query.download === undefined) return next();
  const rel = decodeURIComponent(req.path).replace(/^\/+/, "");
  const abs = path.resolve(config.dataDir, rel);
  if (!abs.startsWith(config.dataDir + path.sep) || !fs.existsSync(abs)) return res.status(404).end();
  res.download(abs, typeof req.query.name === "string" ? path.basename(req.query.name) : path.basename(abs));
});
app.use("/media", express.static(config.dataDir, { fallthrough: false, maxAge: "1h" }));

// Serve the built web app (PWA) in production.
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
if (fs.existsSync(webDist)) {
  // index.html must never be cached, so a new deploy shows up on the next reload.
  app.use(
    express.static(webDist, {
      setHeaders: (res, file) => {
        if (file.endsWith(".html") || file.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.get(/^(?!\/api|\/media).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(webDist, "index.html"));
  });
}

if (process.env.NODE_ENV !== "test") {
  app.listen(config.port, "0.0.0.0", () => console.log(`API on http://localhost:${config.port}`));
}
