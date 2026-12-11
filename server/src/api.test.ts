import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tiva-api-"));
process.env.DATA_DIR = tmp;
process.env.NODE_ENV = "test";
process.env.ADMIN_KEY = "secret-pin";
process.env.RENDER_DEPLOY_HOOK_URL = "http://127.0.0.1:1/deploy-hook";
delete process.env.ANTHROPIC_API_KEY;

const { app } = await import("./index.js");
const { idle } = await import("./queue.js");
const sharp = (await import("sharp")).default;

let base = "";
let server: ReturnType<typeof app.listen>;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("chunked upload: send pieces out of order, retry one, then complete into a job", async () => {
  const img = await sharp({ create: { width: 2000, height: 1500, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 60 } } })
    .png()
    .toBuffer();
  assert.ok(img.length > 4 * 1024 * 1024, `test image should need 2+ chunks (got ${img.length})`);

  const start = await post("/api/uploads", { name: "beach.png", type: "image/png", size: img.length, options: {} });
  assert.equal(start.status, 201);
  const { id, chunkSize, chunks } = (await start.json()) as { id: string; chunkSize: number; chunks: number };
  assert.equal(chunks, Math.ceil(img.length / chunkSize));

  const send = (i: number) =>
    fetch(`${base}/api/uploads/${id}/chunks/${i}`, { method: "PUT", body: img.subarray(i * chunkSize, (i + 1) * chunkSize) });

  // Complete too early -> server says which pieces are missing.
  for (let i = chunks - 1; i >= 1; i--) assert.equal((await send(i)).status, 200);
  const early = await post(`/api/uploads/${id}/complete`, {});
  assert.equal(early.status, 409);
  assert.deepEqual(((await early.json()) as { missing: number[] }).missing, [0]);

  // A short (cut-off) piece is rejected, the retry goes through.
  const cut = await fetch(`${base}/api/uploads/${id}/chunks/0`, { method: "PUT", body: img.subarray(0, 1000) });
  assert.equal(cut.status, 400);
  assert.equal((await send(0)).status, 200);
  assert.equal((await send(0)).status, 200, "sending the same piece twice is fine");

  const done = await post(`/api/uploads/${id}/complete`, {});
  assert.equal(done.status, 201);
  const job = (await done.json()) as { id: string; kind: string; originalName: string };
  assert.equal(job.kind, "photo");
  assert.equal(job.originalName, "beach.png");

  await idle();
  const final = (await (await fetch(`${base}/api/jobs/${job.id}`)).json()) as { status: string; input: string };
  assert.equal(final.status, "done");
  assert.deepEqual(fs.readFileSync(path.join(tmp, final.input)), img, "file is rebuilt byte for byte");
});

test("uploads reject non-media and oversize files", async () => {
  assert.equal((await post("/api/uploads", { name: "a.pdf", type: "application/pdf", size: 10 })).status, 400);
  assert.equal((await post("/api/uploads", { name: "a.mp4", type: "video/mp4", size: 5 * 1024 ** 3 })).status, 400);
});

test("several jobs run one at a time", async () => {
  const small = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#48a" } }).jpeg().toBuffer();
  const ids: string[] = [];
  for (let n = 0; n < 3; n++) {
    const s = (await (await post("/api/uploads", { name: `p${n}.jpg`, type: "image/jpeg", size: small.length })).json()) as { id: string };
    await fetch(`${base}/api/uploads/${s.id}/chunks/0`, { method: "PUT", body: small });
    ids.push(((await (await post(`/api/uploads/${s.id}/complete`, {})).json()) as { id: string }).id);
  }
  const statuses = await Promise.all(ids.map(async (i) => ((await (await fetch(`${base}/api/jobs/${i}`)).json()) as { status: string }).status));
  assert.ok(statuses.filter((s) => s === "running").length <= 1, statuses.join(","));
  await idle();
  for (const i of ids) assert.equal(((await (await fetch(`${base}/api/jobs/${i}`)).json()) as { status: string }).status, "done");
});

test("deploy button needs the admin key", async () => {
  assert.equal((await post("/api/admin/deploy", {})).status, 401);
  assert.equal((await post("/api/admin/deploy", {}, { "x-admin-key": "wrong" })).status, 401);
  // Right key: the server calls the hook (unreachable here), so it reports a 502 instead of a 401.
  assert.equal((await post("/api/admin/deploy", {}, { "x-admin-key": "secret-pin" })).status, 502);
  const health = (await (await fetch(base + "/api/health")).json()) as { deploy: boolean };
  assert.equal(health.deploy, true);
});

test("montage: hold finished uploads, then join them into one job", async () => {
  const small = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#a48" } }).jpeg().toBuffer();
  const ids: string[] = [];
  for (let n = 0; n < 2; n++) {
    const s = (await (await post("/api/uploads", { name: `m${n}.jpg`, type: "image/jpeg", size: small.length })).json()) as { id: string };
    await fetch(`${base}/api/uploads/${s.id}/chunks/0`, { method: "PUT", body: small });
    const held = await post(`/api/uploads/${s.id}/complete`, { hold: true });
    assert.equal(held.status, 200);
    assert.deepEqual(await held.json(), { id: s.id, held: true });
    ids.push(s.id);
  }
  // Not held / unknown / too few are refused.
  assert.equal((await post("/api/montage", { uploads: [ids[0]] })).status, 400);
  assert.equal((await post("/api/montage", { uploads: [ids[0], "nope"] })).status, 409);
  assert.equal((await post("/api/montage", { uploads: [ids[0], ids[0]] })).status, 400);

  const r = await post("/api/montage", { uploads: ids, options: { aspect: "9:16" } });
  assert.equal(r.status, 201);
  const job = (await r.json()) as { id: string; kind: string; inputs: { kind: string }[] };
  assert.equal(job.kind, "montage");
  assert.deepEqual(job.inputs.map((i) => i.kind), ["photo", "photo"]);
  // The uploads are used up.
  assert.equal((await fetch(`${base}/api/uploads/${ids[0]}`)).status, 404);
  await idle();
  const final = (await (await fetch(`${base}/api/jobs/${job.id}`)).json()) as { status: string; finalOutput: string };
  assert.equal(final.status, "done");
  assert.match(final.finalOutput, /02-montage\.mp4$/);
});

test("own music: upload it, see it in the list, play it", async () => {
  const fsP = await import("node:fs/promises");
  const { ffmpeg } = await import("./ffmpeg.js");
  const f = path.join(tmp, "song.mp3");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:duration=2", f]);
  const body = await fsP.readFile(f);
  assert.equal((await fetch(`${base}/api/music/notes.txt`, { method: "PUT", body })).status, 400);
  const r = await fetch(`${base}/api/music/${encodeURIComponent("My Song.mp3")}`, { method: "PUT", body });
  assert.equal(r.status, 201);
  const { track } = (await r.json()) as { track: string };
  assert.equal(track, "mine/My Song.mp3");
  const list = (await (await fetch(base + "/api/music")).json()) as string[];
  assert.ok(list.includes(track));
  const play = await fetch(`${base}/api/music/play?name=${encodeURIComponent(track)}`);
  assert.equal(play.status, 200);
  assert.equal((await play.arrayBuffer()).byteLength, body.length);
  assert.equal((await fetch(`${base}/api/music/play?name=../../etc/passwd`)).status, 404);
  const info = (await (await fetch(`${base}/api/music/info?name=${encodeURIComponent(track)}`)).json()) as { duration: number };
  assert.ok(Math.abs(info.duration - 2) < 0.2, `expected ~2s, got ${info.duration}`);
  assert.equal((await fetch(`${base}/api/music/info?name=nope.mp3`)).status, 404);
});
