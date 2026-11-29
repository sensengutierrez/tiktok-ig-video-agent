import type { Job, Options } from "./types";

export async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json() as Promise<T>;
}

/** Upload with progress (fetch has no upload progress, so use XHR). */
export function uploadFile(file: File, options: Options, onProgress: (pct: number) => void): Promise<Job> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("options", JSON.stringify(options));
    form.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/jobs");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      const body = JSON.parse(xhr.responseText || "{}");
      xhr.status < 300 ? resolve(body as Job) : reject(new Error(body.error ?? "Upload failed"));
    };
    xhr.onerror = () => reject(new Error("Walang connection sa server"));
    xhr.send(form);
  });
}
