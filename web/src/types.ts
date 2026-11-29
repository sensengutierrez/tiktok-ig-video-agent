// Mirrors server/src/types.ts
export type TaskStatus = "queued" | "running" | "done" | "skipped" | "failed";
export interface AgentTask {
  agent: string;
  title: string;
  task: string;
  status: TaskStatus;
  durationMs?: number;
  summary?: string;
  metrics?: Record<string, string | number>;
  output?: string;
  progress?: number;
  logs: string[];
  error?: string;
}
export interface Job {
  id: string;
  kind: "video" | "photo" | "montage";
  originalName: string;
  createdAt: string;
  status: "queued" | "running" | "done" | "failed";
  tasks: AgentTask[];
  finalOutput?: string;
  thumb?: string;
  report?: { caption: string; hashtags: string[]; summary: string; generatedBy: "claude" | "rules" };
}
export interface Options {
  aspect: "9:16" | "4:5" | "1:1";
  fit: "blur" | "crop";
  removeSilence: boolean;
  captions: boolean;
  music: string;
  muteOriginal: boolean;
  transition: Transition;
  rotate: Rotation;
}
export type Transition = "mix" | "zoom" | "flash" | "whip" | "glitch" | "fade";
export type Rotation = 0 | 90 | 180 | 270;
