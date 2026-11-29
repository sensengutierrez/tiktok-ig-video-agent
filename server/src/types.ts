/** "montage" joins several videos and photos into one video. */
export type MediaKind = "video" | "photo" | "montage";
export type AgentId = "cutter" | "formatter" | "captioner" | "music" | "photo" | "reporter";
export type TaskStatus = "queued" | "running" | "done" | "skipped" | "failed";
export type JobStatus = "queued" | "running" | "done" | "failed";

export interface JobOptions {
  /** Target aspect: 9:16 for TikTok/Reels, 4:5 for IG feed (photos), 1:1 square */
  aspect: "9:16" | "4:5" | "1:1";
  /** How to fit into the frame: blurred background fill, or crop to fill */
  fit: "blur" | "crop";
  /** Remove silent gaps (Cutter) */
  removeSilence: boolean;
  /** Burn subtitles (Captioner) */
  captions: boolean;
  /** Background music file name from MUSIC_DIR, or "" for none */
  music: string;
}

export interface AgentTask {
  agent: AgentId;
  title: string;
  /** What this agent is responsible for, shown on the dashboard */
  task: string;
  status: TaskStatus;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  summary?: string;
  metrics?: Record<string, string | number>;
  /** Media URL of this agent's output, if it produced a file */
  output?: string;
  logs: string[];
  error?: string;
}

export interface JobReport {
  caption: string;
  hashtags: string[];
  summary: string;
  generatedBy: "claude" | "rules";
}

export interface Job {
  id: string;
  kind: MediaKind;
  originalName: string;
  createdAt: string;
  status: JobStatus;
  options: JobOptions;
  input: string;
  /** Montage only: the files to join, in order (paths relative to the data dir). */
  inputs?: MontageItem[];
  tasks: AgentTask[];
  finalOutput?: string;
  report?: JobReport;
}

export interface MontageItem {
  kind: "video" | "photo";
  path: string;
  name: string;
}

export interface AgentContext {
  job: Job;
  /** Absolute path of the file this agent should work on */
  inputPath: string;
  /** Absolute job directory for writing outputs */
  workDir: string;
  /** Data shared between agents (e.g. transcript) */
  shared: Record<string, unknown>;
  log: (msg: string) => void;
}

export interface AgentResult {
  status: "done" | "skipped";
  summary: string;
  /** Absolute path of a new file. Becomes the next agent's input. */
  outputPath?: string;
  metrics?: Record<string, string | number>;
}

export interface Agent {
  id: AgentId;
  title: string;
  task: string;
  appliesTo: MediaKind[];
  run(ctx: AgentContext): Promise<AgentResult>;
}
