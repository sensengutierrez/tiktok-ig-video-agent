import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tiva-"));
process.env.DATA_DIR = tmp;
process.env.MUSIC_DIR = path.join(tmp, "music");
fs.mkdirSync(process.env.MUSIC_DIR);
process.env.NODE_ENV = "test";
delete process.env.ANTHROPIC_API_KEY;

const { parseSilences, keepSegments } = await import("./agents/cutter.js");
const { srtToText } = await import("./agents/captioner.js");
const { ffmpeg, probe } = await import("./ffmpeg.js");
const { planTasks, runPipeline } = await import("./pipeline.js");
const { jobDir } = await import("./store.js");

test("parseSilences reads ffmpeg silencedetect output", () => {
  const log = "[silencedetect] silence_start: 1.5\n[silencedetect] silence_end: 3.2 | silence_duration: 1.7\n[silencedetect] silence_start: 8\n";
  assert.deepEqual(parseSilences(log, 10), [{ start: 1.5, end: 3.2 }, { start: 8, end: 10 }]);
});

test("keepSegments keeps speech with padding", () => {
  const keep = keepSegments([{ start: 2, end: 4 }], 6, 0.1);
  assert.deepEqual(keep.map((s) => [+s.start.toFixed(2), +s.end.toFixed(2)]), [[0, 2.1], [3.9, 6]]);
});

test("srtToText strips numbers and timings", () => {
  const srt = "1\n00:00:00,000 --> 00:00:01,000\nHello po\n\n2\n00:00:01,000 --> 00:00:02,000\nmga ka-TikTok\n";
  assert.equal(srtToText(srt), "Hello po mga ka-TikTok");
});

function makeJob(id: string, kind: "video" | "photo" | "montage", input: string, music = "") {
  const job = {
    id, kind, originalName: path.basename(input), createdAt: new Date().toISOString(),
    status: "queued" as const, input: path.relative(tmp, input), tasks: [] as never[],
    options: { aspect: kind === "video" ? "9:16" : "4:5", fit: "blur", removeSilence: true, captions: true, music: "" },
  };
  job.options.music = music;
  return { ...job, tasks: planTasks(job as never) } as never;
}

test("video pipeline cuts silence and outputs 1080x1920", async () => {
  const dir = jobDir("vid1");
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, "input.mp4");
  // 2s tone, 3s silence, 2s tone on a landscape 640x360 clip
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=3", path.join(tmp, "music", "chill.mp3")]);
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=7",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=7",
    "-filter_complex", "[1:a]volume='if(between(t,2,5),0,1)':eval=frame[a]",
    "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-c:a", "aac", "-shortest", input,
  ]);
  const job = makeJob("vid1", "video", input, "chill.mp3") as any;
  await runPipeline(job);
  const byId = Object.fromEntries(job.tasks.map((t: any) => [t.agent, t]));
  assert.equal(byId.cutter.status, "done", byId.cutter.error);
  assert.equal(byId.formatter.status, "done", byId.formatter.error);
  assert.equal(byId.captioner.status, "skipped");
  assert.equal(byId.music.status, "done", byId.music.error);
  assert.equal(byId.reporter.status, "done");
  assert.equal(job.report.generatedBy, "rules");
  const out = path.join(tmp, job.finalOutput.replace("/media/", ""));
  const info = await probe(out);
  assert.equal(info.width, 1080);
  assert.equal(info.height, 1920);
  assert.ok(info.duration < 6, `expected cut video, got ${info.duration}s`);
});

test("photo pipeline enhances and crops to 4:5", async () => {
  const sharp = (await import("sharp")).default;
  const dir = jobDir("pic1");
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, "input.jpg");
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#7a5" } }).jpeg().toFile(input);
  const job = makeJob("pic1", "photo", input) as any;
  await runPipeline(job);
  assert.deepEqual(job.tasks.map((t: any) => t.status), ["done", "done"]);
  const meta = await sharp(path.join(tmp, job.finalOutput.replace("/media/", ""))).metadata();
  assert.equal(meta.width, 1080);
  assert.equal(meta.height, 1350);
});

test("montage joins videos and photos into one 9:16 video with music", async () => {
  const sharp = (await import("sharp")).default;
  const dir = jobDir("mon1");
  fs.mkdirSync(dir, { recursive: true });
  const v1 = path.join(dir, "in-00.mp4");
  const p1 = path.join(dir, "in-01.jpg");
  const v2 = path.join(dir, "in-02.mp4");
  const p2 = path.join(dir, "in-03.png");
  // Landscape clip with sound, a portrait clip with no sound, and two photos of different shapes.
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc=size=640x360:rate=25:duration=2",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2:sample_rate=44100",
    "-c:v", "libx264", "-c:a", "aac", "-shortest", v1,
  ]);
  await ffmpeg(["-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=1.5", "-c:v", "libx264", v2]);
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#c63" } }).jpeg().toFile(p1);
  await sharp({ create: { width: 700, height: 1200, channels: 3, background: "#36c" } }).png().toFile(p2);
  if (!fs.existsSync(path.join(tmp, "music", "chill.mp3"))) {
    await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=3", path.join(tmp, "music", "chill.mp3")]);
  }
  const rel = (p: string) => path.relative(tmp, p);
  // A 100 BPM track: photos become 6 beats (3.6s), the 2s clip is cut to 3 beats (1.8s).
  fs.copyFileSync(path.join(tmp, "music", "chill.mp3"), path.join(tmp, "music", "beat_100bpm.mp3"));
  const job = makeJob("mon1", "montage", v1, "beat_100bpm.mp3") as any;
  job.options.aspect = "9:16";
  job.options.transition = "mix";
  job.inputs = [
    { kind: "video", path: rel(v1), name: "a.mp4" },
    { kind: "photo", path: rel(p1), name: "b.jpg" },
    { kind: "video", path: rel(v2), name: "c.mp4" },
    { kind: "photo", path: rel(p2), name: "d.png" },
  ];
  job.tasks = planTasks(job);
  assert.deepEqual(job.tasks.map((t: any) => t.agent), ["photo", "formatter", "music", "reporter"]);
  await runPipeline(job);
  for (const t of job.tasks) assert.equal(t.status, "done", `${t.agent}: ${t.error}`);
  const out = path.join(tmp, job.finalOutput.replace("/media/", ""));
  const info = await probe(out);
  assert.equal(info.width, 1080);
  assert.equal(info.height, 1920);
  assert.ok(info.hasAudio);
  // 1.8s + 3.6s + 1.5s (too short to trim) + 3.6s
  assert.ok(Math.abs(info.duration - 10.5) < 0.4, `expected ~10.5s, got ${info.duration}s`);
  assert.equal(job.tasks.find((t: any) => t.agent === "formatter").metrics.bpm, 100);
  assert.match(job.report.caption, /moments/);
  assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith("piece-")), "pieces are cleaned up");
});

test("photo turns: camera orientation (EXIF) and a turn chosen by hand", async () => {
  const sharp = (await import("sharp")).default;
  const half = (w: number, h: number) =>
    sharp({ create: { width: w, height: h, channels: 3, background: "#0000ff" } })
      .composite([{ input: { create: { width: w / 2, height: h, channels: 3, background: "#ff0000" } }, left: 0, top: 0 }]);
  const topPixel = async (file: string) => {
    const { data } = await sharp(file).extract({ left: 540, top: 20, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    return data[0] > data[2] + 80 ? "red" : data[2] > data[0] + 80 ? "blue" : `${data[0]},${data[2]}`;
  };
  // Left half red. Turned a quarter clockwise, red ends up on top.
  for (const [id, prep, rotate] of [
    ["rot-hand", (f: string) => half(1600, 900).jpeg().toFile(f), 90],
    ["rot-exif", (f: string) => half(1600, 900).jpeg().withMetadata({ orientation: 6 }).toFile(f), 0],
  ] as const) {
    const dir = jobDir(id);
    fs.mkdirSync(dir, { recursive: true });
    const input = path.join(dir, "input.jpg");
    await prep(input);
    const job = makeJob(id, "photo", input) as any;
    job.options.fit = "crop";
    job.options.rotate = rotate;
    await runPipeline(job);
    assert.equal(job.status, "done", job.tasks[0].error);
    assert.equal(await topPixel(path.join(tmp, job.finalOutput.replace("/media/", ""))), "red", id);
    assert.match(job.thumb, /thumb-\d+\.jpg$/);
  }
});

test("original sound off: no music means a silent video, with music means music only", async () => {
  const dir = jobDir("mute1");
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, "input.mp4");
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=2",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-c:v", "libx264", "-c:a", "aac", "-shortest", input,
  ]);
  const job = makeJob("mute1", "video", input) as any;
  job.options.removeSilence = false;
  job.options.muteOriginal = true;
  await runPipeline(job);
  const byId = Object.fromEntries(job.tasks.map((t: any) => [t.agent, t]));
  assert.equal(byId.music.status, "done", byId.music.error);
  const info = await probe(path.join(tmp, job.finalOutput.replace("/media/", "")));
  assert.equal(info.hasAudio, false);
});

test("beat sync: photo time and video cuts land on the beat", async () => {
  const { photoSeconds, onBeat, transitionFor } = await import("./agents/montage.js");
  const { bpmOf, trackTitle } = await import("./agents/music.js");
  assert.equal(photoSeconds(null), 3);
  assert.ok(Math.abs(photoSeconds(100) - 3.6) < 1e-9);
  assert.ok(Math.abs(onBeat(2.0, 100) - 1.8) < 1e-9);
  assert.equal(bpmOf("budots-bounce_128bpm.mp3"), 128);
  assert.equal(trackTitle("budots-bounce_128bpm.mp3"), "Budots Bounce");
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => transitionFor("mix", i)), ["zoom", "flash", "whip", "glitch", "zoom"]);
});

test("music: volume, start point and no ducking go into the mix", async () => {
  const dir = jobDir("mus1");
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, "input.mp4");
  const song = path.join(tmp, "music", "long_song.mp3");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:duration=20", song]);
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=3",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
    "-c:v", "libx264", "-c:a", "aac", "-shortest", input,
  ]);
  const job = makeJob("mus1", "video", input, "long_song.mp3") as any;
  Object.assign(job.options, { removeSilence: false, musicVolume: 90, musicStart: 12, ducking: false });
  await runPipeline(job);
  const t = job.tasks.find((x: any) => x.agent === "music");
  assert.equal(t.status, "done", t.error);
  assert.equal(t.metrics.volume, "90%");
  assert.equal(t.metrics.start, "0:12");
  assert.equal(t.metrics.ducking, "off");
  assert.match(t.summary, /simula sa 0:12/);

  // A start past the end of the song falls back to the top instead of silence.
  const job2 = makeJob("mus2", "video", input, "long_song.mp3") as any;
  fs.mkdirSync(jobDir("mus2"), { recursive: true });
  Object.assign(job2.options, { removeSilence: false, musicStart: 600 });
  await runPipeline(job2);
  const t2 = job2.tasks.find((x: any) => x.agent === "music");
  assert.equal(t2.status, "done", t2.error);
  assert.equal(t2.metrics.start, undefined);
});

test("one photo + music becomes a short video with sound", async () => {
  const sharp = (await import("sharp")).default;
  const dir = jobDir("pm1");
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, "in-00.jpg");
  await sharp({ create: { width: 1200, height: 1600, channels: 3, background: "#a5c" } }).jpeg().toFile(p);
  fs.copyFileSync(path.join(tmp, "music", "chill.mp3"), path.join(tmp, "music", "pop_120bpm.mp3"));
  const job = makeJob("pm1", "montage", p, "pop_120bpm.mp3") as any;
  job.options.aspect = "9:16";
  job.inputs = [{ kind: "photo", path: path.relative(tmp, p), name: "me.jpg" }];
  job.tasks = planTasks(job);
  await runPipeline(job);
  for (const t of job.tasks) assert.equal(t.status, "done", `${t.agent}: ${t.error}`);
  const info = await probe(path.join(tmp, job.finalOutput.replace("/media/", "")));
  assert.ok(info.hasAudio);
  assert.equal(info.height, 1920);
  // 120 BPM: 10s is exactly 20 beats.
  assert.ok(Math.abs(info.duration - 10) < 0.3, `expected ~10s, got ${info.duration}s`);
});
