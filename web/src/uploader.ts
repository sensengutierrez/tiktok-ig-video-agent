import { useSyncExternalStore } from "react";
import type { Job, Options } from "./types";

/**
 * Upload queue that lives outside React, so uploads keep going when you switch tabs.
 * Each file goes up in small pieces; a piece that fails is retried with a back-off,
 * so a weak signal slows the upload down instead of hanging it.
 */
export type ItemStatus = "waiting" | "uploading" | "processing" | "error";
export interface UploadItem {
  key: string;
  file: File;
  options: Options;
  status: ItemStatus;
  /** 0..1 */
  progress: number;
  jobId?: string;
  error?: string;
  note?: string;
}

let items: UploadItem[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  items = [...items];
  listeners.forEach((l) => l());
};
const patch = (key: string, p: Partial<UploadItem>) => {
  items = items.map((i) => (i.key === key ? { ...i, ...p } : i));
  listeners.forEach((l) => l());
};

export function useUploads(): UploadItem[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
}

export function addUploads(files: File[], optionsFor: (f: File) => Options): void {
  for (const file of files) {
    items.push({ key: crypto.randomUUID(), file, options: optionsFor(file), status: "waiting", progress: 0 });
  }
  emit();
  void pump();
}

export function retryUpload(key: string): void {
  patch(key, { status: "waiting", error: undefined });
  void pump();
}

export function removeUpload(key: string): void {
  items = items.filter((i) => i.key !== key || i.status === "uploading");
  emit();
}

export function clearFinished(): void {
  items = items.filter((i) => i.status !== "processing");
  emit();
}

// Upload two files at a time: faster on good signal, gentle on a weak one.
const PARALLEL_FILES = 2;
let active = 0;

async function pump(): Promise<void> {
  while (active < PARALLEL_FILES) {
    const next = items.find((i) => i.status === "waiting");
    if (!next) return;
    active++;
    patch(next.key, { status: "uploading", progress: 0, note: undefined });
    uploadOne(next)
      .then((job) => patch(next.key, { status: "processing", progress: 1, jobId: job.id, note: undefined }))
      .catch((e: Error) => patch(next.key, { status: "error", error: e.message, note: undefined }))
      .finally(() => {
        active--;
        void pump();
      });
  }
}

async function json<T>(r: Response): Promise<T> {
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Server error ${r.status}`);
  return body as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries anything that fails for network reasons; gives up on real errors (4xx). */
async function withRetry<T>(key: string, what: () => Promise<T>, tries = 8): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await what();
    } catch (e) {
      const err = e as Error & { status?: number };
      if (n >= tries || (err.status && err.status >= 400 && err.status < 500)) throw err;
      const wait = Math.min(15000, 800 * 2 ** (n - 1));
      patch(key, { note: `Mahina signal, uulitin in ${Math.round(wait / 1000)}s...` });
      await sleep(wait);
      if (!navigator.onLine) await new Promise((r) => addEventListener("online", r, { once: true }));
      patch(key, { note: undefined });
    }
  }
}

function putChunk(url: string, blob: Blob, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status < 300) return resolve();
      const err = new Error(JSON.parse(xhr.responseText || "{}").error ?? `Server error ${xhr.status}`) as Error & { status: number };
      err.status = xhr.status;
      reject(err);
    };
    xhr.onerror = () => reject(new Error("Nawala ang connection"));
    xhr.ontimeout = () => reject(new Error("Timeout"));
    xhr.send(blob);
  });
}

async function uploadOne(item: UploadItem): Promise<Job> {
  const { file, key } = item;
  const type = file.type || (/\.(mov|mp4|m4v|webm|mkv)$/i.test(file.name) ? "video/mp4" : "image/jpeg");
  const start = await withRetry(key, () =>
    fetch("/api/uploads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: file.name, type, size: file.size, options: item.options }),
    }).then((r) => json<{ id: string; chunkSize: number; chunks: number }>(r)),
  );
  const { id, chunkSize, chunks } = start;
  const done = new Array<number>(chunks).fill(0);
  const report = () => patch(key, { progress: done.reduce((a, b) => a + b, 0) / file.size });

  // Three pieces in flight keeps the connection busy without flooding it.
  let next = 0;
  const worker = async () => {
    while (next < chunks) {
      const i = next++;
      const blob = file.slice(i * chunkSize, Math.min(file.size, (i + 1) * chunkSize));
      await withRetry(key, async () => {
        done[i] = 0;
        await putChunk(`/api/uploads/${id}/chunks/${i}`, blob, (loaded) => {
          done[i] = loaded;
          report();
        });
        done[i] = blob.size;
        report();
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chunks) }, worker));

  return withRetry(key, async () => {
    const r = await fetch(`/api/uploads/${id}/complete`, { method: "POST" });
    if (r.status === 409) {
      // Server lost a piece (e.g. it restarted). Send just the missing ones again.
      const { missing } = (await r.json()) as { missing: number[] };
      for (const i of missing) await putChunk(`/api/uploads/${id}/chunks/${i}`, file.slice(i * chunkSize, (i + 1) * chunkSize), () => {});
      throw new Error("Kulang pa ang pieces");
    }
    return json<Job>(r);
  });
}

/** Warn before closing the page while files are still going up. */
addEventListener("beforeunload", (e) => {
  if (items.some((i) => i.status === "uploading" || i.status === "waiting")) e.preventDefault();
});
