import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

/**
 * Chunked, resumable uploads. A phone on mobile data drops big single-request uploads,
 * so the client sends the file in small pieces and retries only the piece that failed.
 * State lives on disk next to the partial file, so a retry after a reconnect still works.
 */
export const CHUNK_SIZE = 4 * 1024 * 1024;
export const MAX_FILE = 1024 * 1024 * 1024;

export interface UploadSession {
  id: string;
  name: string;
  type: string;
  size: number;
  options: unknown;
  chunks: number;
  received: number[];
  createdAt: string;
  /** Finished but kept for a montage instead of starting its own job. */
  held?: boolean;
}

const dir = () => path.join(config.dataDir, "uploads");
const metaPath = (id: string) => path.join(dir(), `${id}.json`);
export const partPath = (id: string) => path.join(dir(), `${id}.part`);
const sessions = new Map<string, UploadSession>();

function save(s: UploadSession) {
  sessions.set(s.id, s);
  fs.writeFileSync(metaPath(s.id), JSON.stringify(s));
}

export function getUpload(id: string): UploadSession | undefined {
  if (!/^[\w-]+$/.test(id)) return undefined;
  if (sessions.has(id)) return sessions.get(id);
  if (!fs.existsSync(metaPath(id))) return undefined;
  const s = JSON.parse(fs.readFileSync(metaPath(id), "utf8")) as UploadSession;
  sessions.set(id, s);
  return s;
}

export function startUpload(name: string, type: string, size: number, options: unknown): UploadSession | { error: string } {
  if (!type.startsWith("video/") && !type.startsWith("image/")) return { error: "Video o photo lang ang pwede" };
  if (!Number.isInteger(size) || size <= 0) return { error: "Walang laman ang file" };
  if (size > MAX_FILE) return { error: "Hanggang 1 GB lang bawat file" };
  fs.mkdirSync(dir(), { recursive: true });
  const s: UploadSession = {
    id: crypto.randomUUID(),
    name: path.basename(name || "upload"),
    type, size, options,
    chunks: Math.ceil(size / CHUNK_SIZE),
    received: [],
    createdAt: new Date().toISOString(),
  };
  fs.closeSync(fs.openSync(partPath(s.id), "w"));
  save(s);
  return s;
}

export async function writeChunk(s: UploadSession, index: number, data: Buffer): Promise<string | null> {
  if (!Number.isInteger(index) || index < 0 || index >= s.chunks) return "Maling chunk number";
  const expected = index === s.chunks - 1 ? s.size - index * CHUNK_SIZE : CHUNK_SIZE;
  if (data.length !== expected) return `Kulang ang chunk (${data.length}/${expected})`;
  const fh = await fs.promises.open(partPath(s.id), "r+");
  try {
    await fh.write(data, 0, data.length, index * CHUNK_SIZE);
  } finally {
    await fh.close();
  }
  if (!s.received.includes(index)) s.received.push(index);
  save(s);
  return null;
}

export const missingChunks = (s: UploadSession) =>
  Array.from({ length: s.chunks }, (_, i) => i).filter((i) => !s.received.includes(i));

export function holdUpload(s: UploadSession): void {
  s.held = true;
  save(s);
}

export function finishUpload(s: UploadSession): void {
  sessions.delete(s.id);
  fs.rmSync(metaPath(s.id), { force: true });
}

/** Drop abandoned uploads older than a day so the free disk doesn't fill up. */
export function sweepUploads(maxAgeMs = 24 * 3600 * 1000): void {
  if (!fs.existsSync(dir())) return;
  const now = Date.now();
  for (const f of fs.readdirSync(dir())) {
    const abs = path.join(dir(), f);
    try {
      if (now - fs.statSync(abs).mtimeMs > maxAgeMs) fs.rmSync(abs, { force: true });
    } catch {
      /* already gone */
    }
  }
}
