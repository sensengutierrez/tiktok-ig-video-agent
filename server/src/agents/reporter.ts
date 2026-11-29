import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import type { Agent, AgentResult, AgentTask, Job, JobReport } from "../types.js";

const REPORT_SCHEMA = {
  type: "object",
  properties: {
    caption: { type: "string", description: "Post caption, 1-2 short sentences, with emoji if it fits" },
    hashtags: { type: "array", items: { type: "string" }, description: "5-8 hashtags, each starting with #" },
    summary: { type: "string", description: "2-3 sentence recap of what the agents did to this file" },
  },
  required: ["caption", "hashtags", "summary"],
  additionalProperties: false,
} as const;

export function rulesReport(job: Job, tasks: AgentTask[]): JobReport {
  const done = tasks.filter((t) => t.status === "done" && t.agent !== "reporter");
  const summary = done.length
    ? done.map((t) => `${t.title}: ${t.summary}`).join(" ")
    : "Walang binago ang mga agent sa file na ito.";
  return {
    caption: job.kind === "video" ? "Bagong upload! 🎬" : job.kind === "montage" ? "Mga moments na 'to 💫" : "New post ✨",
    hashtags:
      job.kind === "photo" ? ["#instagood", "#photooftheday", "#ph"]
      : job.kind === "montage" ? ["#fyp", "#photodump", "#reels", "#tiktokph"]
      : ["#fyp", "#tiktokph", "#reels", "#viral"],
    summary,
    generatedBy: "rules",
  };
}

async function claudeReport(job: Job, tasks: AgentTask[], transcript: string): Promise<JobReport> {
  const client = new Anthropic();
  const work = tasks
    .filter((t) => t.agent !== "reporter")
    .map((t) => `- ${t.title} [${t.status}]: ${t.summary ?? ""} ${JSON.stringify(t.metrics ?? {})}`)
    .join("\n");
  const msg = await client.beta.messages.create({
    model: config.claudeModel,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: REPORT_SCHEMA } },
    system:
      "You write post copy for a Filipino creator's TikTok and Instagram posts. Write in natural Taglish. " +
      "Base the caption on the transcript when there is one; never invent facts about the content.",
    messages: [
      {
        role: "user",
        content:
          `File type: ${job.kind === "montage" ? `montage of ${job.inputs?.length ?? 0} videos/photos joined into one video` : job.kind}\n` +
          `Original file name: ${job.originalName}\n` +
          `Agent work log:\n${work}\n\nTranscript:\n${transcript || "(none)"}`,
      },
    ],
  });
  if (msg.stop_reason === "refusal") throw new Error("Claude declined to write this report");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = JSON.parse(text) as Omit<JobReport, "generatedBy">;
  return { ...parsed, generatedBy: "claude" };
}

export const reporter: Agent = {
  id: "reporter",
  title: "Reporter",
  task: "Gumawa ng report, caption at hashtags",
  appliesTo: ["video", "photo", "montage"],
  async run(ctx): Promise<AgentResult> {
    const transcript = typeof ctx.shared.transcript === "string" ? ctx.shared.transcript : "";
    let report = rulesReport(ctx.job, ctx.job.tasks);
    if (config.hasClaude) {
      try {
        report = await claudeReport(ctx.job, ctx.job.tasks, transcript);
      } catch (err) {
        ctx.log(`Claude report failed, using rules: ${(err as Error).message}`);
      }
    }
    ctx.job.report = report;
    const done = ctx.job.tasks.filter((t) => t.status === "done" && t.agent !== "reporter").length;
    return {
      status: "done",
      summary: report.generatedBy === "claude" ? "Report at caption gawa ng Claude." : "Report gawa ng rules (walang API key).",
      metrics: { agentsThatEdited: done, hashtags: report.hashtags.length },
    };
  },
};
