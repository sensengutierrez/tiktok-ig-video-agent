import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { z } from "zod";
import { listTracks, MINE, trackPath, userMusicDir } from "./agents/music.js";
import { config } from "./config.js";
import { probe } from "./ffmpeg.js";
import { planTasks } from "./pipeline.js";
import { enqueue, queueLength } from "./queue.js";
import { getJob, jobDir, listJobs, loadJobs, saveJob, unfinishedJobs } from "./store.js";
import { CHUNK_SIZE, finishUpload, getUpload, holdUpload, missingChunks, partPath, startUpload, sweepUploads, writeChunk } from "./uploads.js";
import type { Job, MontageItem } from "./types.js";

/** Most files one montage can join. */
export const MONTAGE_MAX = 30;

const OptionsSchema = z.object({
  aspect: z.enum(["9:16", "4:5", "1:1"]).default("9:16"),
  fit: z.enum(["blur", "crop"]).default("blur"),
  removeSilence: z.boolean().default(true),
  captions: z.boolean().default(true),
  music: z.string().default(""),
  muteOriginal: z.boolean().default(false),
  musicVolume: z.number().int().min(0).max(100).default(60),
  musicStart: z.number().min(0).max(1800).default(0),
  ducking: z.boolean().default(true),
  transition: z.enum(["fade", "flash", "zoom", "whip", "glitch", "mix"]).default("mix"),
  rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
});

fs.mkdirSync(path.join(config.dataDir, "uploads"), { recursive: true });
loadJobs();
// Server restarted mid-job: start those jobs over instead of leaving them stuck.
for (const job of unfinishedJobs()) {
  if (!fs.existsSync(path.join(config.dataDir, job.input))) {
    job.status = "failed";
    saveJob(job);
    continue;
  }
  job.status = "queued";
  job.tasks = planTasks(job);
  saveJob(job);
  enqueue(job);
}
sweepUploads();
setInterval(() => sweepUploads(), 3600 * 1000).unref();

const upload = multer({
  dest: path.join(config.dataDir, "uploads"),
  limits: { fileSize: 1024 * 1024 * 1024 },
});

export const app = express();
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    version: config.version,
    claude: config.hasClaude,
    captions: Boolean(config.whisperBin && config.whisperModel),
    queue: queueLength(),
    deploy: Boolean(config.deployHook && config.adminKey),
  });
});

app.get("/api/music", async (_req, res) => res.json(await listTracks()));

// Listen to a track before picking it: /api/music/play?name=<track>
app.get("/api/music/play", (req, res) => {
  const abs = trackPath(String(req.query.name ?? ""));
  if (!abs) return res.status(404).json({ error: "Walang ganyang track" });
  res.sendFile(abs, { maxAge: "1d" });
});

// How long a track is, so the app can offer a start point inside it: /api/music/info?name=<track>
app.get("/api/music/info", async (req, res) => {
  const abs = trackPath(String(req.query.name ?? ""));
  if (!abs) return res.status(404).json({ error: "Walang ganyang track" });
  const info = await probe(abs).catch(() => null);
  res.json({ duration: info?.duration ?? 0 });
});

// Add your own music (sent as the raw file body). Returns the track name to use in options.music.
app.put(
  "/api/music/:name",
  express.raw({ type: () => true, limit: 25 * 1024 * 1024 }),
  (req, res) => {
    const base = path.basename(String(req.params.name)).replace(/[^\w.\- ()]+/g, "_").slice(0, 80);
    if (!/\.(mp3|m4a|wav|aac|ogg|opus|flac)$/i.test(base)) return res.status(400).json({ error: "MP3, M4A, WAV, AAC, OGG o FLAC lang ang pwede" });
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (body.length < 1000) return res.status(400).json({ error: "Walang laman ang file" });
    fs.mkdirSync(userMusicDir(), { recursive: true });
    fs.writeFileSync(path.join(userMusicDir(), base), body);
    res.status(201).json({ track: MINE + base });
  },
);

app.get("/api/jobs", (_req, res) => res.json(listJobs()));

app.get("/api/jobs/:id", (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "not found" });
  res.json(job);
});

type CreateResult = { job: Job } | { error: string };
interface IncomingFile {
  path: string;
  originalname: string;
  mimetype: string;
}

const kindOf = (mime: string) => (mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "photo" : null);

function parseOptions(rawOptions: unknown): { given: Record<string, unknown>; options: Job["options"] } | { error: string } {
  let given: Record<string, unknown>;
  try {
    given =
      typeof rawOptions === "string" && rawOptions ? JSON.parse(rawOptions)
      : rawOptions && typeof rawOptions === "object" ? (rawOptions as Record<string, unknown>)
      : {};
  } catch {
    return { error: "Invalid options" };
  }
  const parsed = OptionsSchema.safeParse(given);
  if (!parsed.success) return { error: "Invalid options" };
  return { given, options: parsed.data };
}

function createJob(file: IncomingFile | undefined, rawOptions: unknown): CreateResult {
  if (!file) return { error: "Walang file na na-upload" };
  const kind = kindOf(file.mimetype);
  if (!kind) {
    fs.rmSync(file.path, { force: true });
    return { error: "Video o photo lang ang pwede" };
  }
  const o = parseOptions(rawOptions);
  if ("error" in o) return o;
  const { given, options } = o;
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
  enqueue(job);
  return { job };
}

app.post("/api/jobs", upload.single("file"), (req, res) => {
  const r = createJob(req.file, req.body?.options);
  if ("error" in r) return res.status(400).json({ error: r.error });
  res.status(201).json(r.job);
});

// ---- Chunked uploads: start, send pieces (retry any piece), then complete ----
app.post("/api/uploads", (req, res) => {
  const { name, type, size, options } = req.body ?? {};
  const r = startUpload(String(name ?? ""), String(type ?? ""), Number(size), options);
  if ("error" in r) return res.status(400).json({ error: r.error });
  res.status(201).json({ id: r.id, chunkSize: CHUNK_SIZE, chunks: r.chunks });
});

app.get("/api/uploads/:id", (req, res) => {
  const s = getUpload(req.params.id);
  if (!s) return res.status(404).json({ error: "Wala na ang upload na ito" });
  res.json({ id: s.id, chunkSize: CHUNK_SIZE, chunks: s.chunks, missing: missingChunks(s) });
});

app.put(
  "/api/uploads/:id/chunks/:index",
  express.raw({ type: () => true, limit: CHUNK_SIZE + 1024 }),
  async (req, res) => {
    const s = getUpload(String(req.params.id));
    if (!s) return res.status(404).json({ error: "Wala na ang upload na ito" });
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const err = await writeChunk(s, Number(req.params.index), body);
    if (err) return res.status(400).json({ error: err });
    res.json({ ok: true, received: s.received.length, chunks: s.chunks });
  },
);

app.post("/api/uploads/:id/complete", (req, res) => {
  const s = getUpload(req.params.id);
  if (!s) return res.status(404).json({ error: "Wala na ang upload na ito" });
  const missing = missingChunks(s);
  if (missing.length) return res.status(409).json({ error: "Kulang pa ang pieces", missing });
  // Part of a montage: keep the file until every piece is in, then POST /api/montage.
  if (req.body?.hold === true) {
    holdUpload(s);
    return res.json({ id: s.id, held: true });
  }
  const r = createJob({ path: partPath(s.id), originalname: s.name, mimetype: s.type }, s.options);
  if ("error" in r) return res.status(400).json({ error: r.error });
  finishUpload(s);
  res.status(201).json(r.job);
});

// ---- Montage: join several finished uploads (videos and photos) into one video ----
app.post("/api/montage", (req, res) => {
  const ids: unknown = req.body?.uploads;
  if (!Array.isArray(ids) || ids.length < 1) return res.status(400).json({ error: "Walang files na pagsasamahin" });
  if (ids.length > MONTAGE_MAX) return res.status(400).json({ error: `Hanggang ${MONTAGE_MAX} files lang bawat montage` });
  if (new Set(ids).size !== ids.length) return res.status(400).json({ error: "May dobleng file" });
  const sessions = ids.map((id) => getUpload(String(id)));
  const missing = ids.filter((_, i) => !sessions[i] || !sessions[i]!.held || missingChunks(sessions[i]!).length);
  if (missing.length) return res.status(409).json({ error: "May files na hindi pa tapos mag-upload", missing });
  const o = parseOptions(req.body?.options ?? {});
  if ("error" in o) return res.status(400).json({ error: o.error });
  // One file is fine only as "photo + music" (a photo turned into a short video with a song).
  if (ids.length < 2 && !o.options.music) return res.status(400).json({ error: "Pumili ng 2 o higit pang files, o lagyan ng music" });

  const id = crypto.randomUUID().slice(0, 8);
  fs.mkdirSync(jobDir(id), { recursive: true });
  const inputs: MontageItem[] = sessions.map((s, i) => {
    const kind = kindOf(s!.type) ?? "photo";
    const ext = path.extname(s!.name).toLowerCase() || (kind === "video" ? ".mp4" : ".jpg");
    const abs = path.join(jobDir(id), `in-${String(i).padStart(2, "0")}${ext}`);
    fs.renameSync(partPath(s!.id), abs);
    finishUpload(s!);
    const r = Number((s!.options as { rotate?: unknown } | null)?.rotate ?? 0);
    const rotate = ([0, 90, 180, 270] as const).find((d) => d === r) ?? 0;
    return { kind, name: s!.name, path: path.relative(config.dataDir, abs), rotate };
  });
  const videos = inputs.filter((x) => x.kind === "video").length;
  const job: Job = {
    id,
    kind: "montage",
    options: o.options,
    originalName: inputs.length === 1 ? `${inputs[0].name} + music` : `Montage (${videos} video, ${inputs.length - videos} photo)`,
    createdAt: new Date().toISOString(),
    status: "queued",
    input: inputs[0].path,
    inputs,
    tasks: [],
  };
  job.tasks = planTasks(job);
  saveJob(job);
  enqueue(job);
  res.status(201).json(job);
});

// ---- Admin: one-tap deploy from the app (calls Render's Deploy Hook) ----
const sameKey = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

app.post("/api/admin/deploy", async (req, res) => {
  if (!config.adminKey || !config.deployHook) {
    return res.status(503).json({ error: "Hindi pa naka-set ang ADMIN_KEY at RENDER_DEPLOY_HOOK_URL sa Render" });
  }
  const key = String(req.get("x-admin-key") ?? "");
  if (!sameKey(key, config.adminKey)) return res.status(401).json({ error: "Mali ang admin key" });
  try {
    const r = await fetch(config.deployHook, { method: "POST" });
    if (!r.ok) return res.status(502).json({ error: `Render said ${r.status}` });
    res.json({ ok: true, from: config.version });
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

// PWA share target: "Share" a video/photo from the phone gallery straight into the app.
app.post("/share", upload.array("file", 30), (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const jobs = files.map((f) => createJob(f, "")).filter((r): r is { job: Job } => "job" in r);
  res.redirect(303, jobs.length === 1 ? `/#/job/${jobs[0].job.id}` : jobs.length ? "/#/jobs" : "/#/");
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
