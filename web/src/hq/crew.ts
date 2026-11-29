import type { TaskStatus } from "../types";

export type AgentId = "cutter" | "formatter" | "captioner" | "music" | "photo" | "reporter";

export interface CrewMember {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  prop: string;
  station: string;
}

/** Desk index = position in this list. */
export const CREW: CrewMember[] = [
  { id: "cutter", name: "Kat", role: "Cutter", color: "#ff4d6d", prop: "✂️", station: "Cut Desk" },
  { id: "formatter", name: "Frame", role: "Formatter", color: "#ffb020", prop: "📐", station: "Frame Lab" },
  { id: "captioner", name: "Subi", role: "Captioner", color: "#4dabf7", prop: "💬", station: "Caption Booth" },
  { id: "music", name: "Beat", role: "Music/SFX", color: "#9775fa", prop: "🎧", station: "Sound Room" },
  { id: "photo", name: "Pixie", role: "Photo Enhancer", color: "#38d9a9", prop: "📷", station: "Photo Studio" },
  { id: "reporter", name: "Repa", role: "Reporter", color: "#f783ac", prop: "📝", station: "Report Desk" },
];

export type Activity = "working" | "waiting" | "done" | "tennis" | "workout" | "coffee";
export type SlotKind = "desk" | "tennis" | "gym" | "lounge";

export interface Placement {
  activity: Activity;
  slot: SlotKind;
  index: number;
}

export const ACTIVITY_LABEL: Record<Activity, string> = {
  working: "Nagtatrabaho",
  waiting: "Naghihintay ng file",
  done: "Tapos na, nagkakape",
  tennis: "Naglalaro ng tennis",
  workout: "Nagwo-workout",
  coffee: "Nagkakape",
};

/**
 * Decide where each crew member goes and what they do.
 * tasks: status per agent for the job being worked on, or empty when HQ is idle.
 */
export function placeCrew(tasks: Partial<Record<AgentId, TaskStatus>>, jobActive: boolean): Record<AgentId, Placement> {
  const out = {} as Record<AgentId, Placement>;
  const offDuty: AgentId[] = [];
  let lounge = 0;

  CREW.forEach((c, desk) => {
    const status = tasks[c.id];
    if (jobActive && (status === "running" || status === "queued")) {
      out[c.id] = { activity: status === "running" ? "working" : "waiting", slot: "desk", index: desk };
    } else if (jobActive && status) {
      out[c.id] = { activity: "done", slot: "lounge", index: lounge++ };
    } else {
      offDuty.push(c.id);
    }
  });

  // Off duty: two play tennis, up to three work out, the rest get coffee.
  // Nobody plays tennis while a job is running.
  let t = 0;
  let g = 0;
  for (const id of offDuty) {
    if (!jobActive && t < 2 && offDuty.length >= 2) out[id] = { activity: "tennis", slot: "tennis", index: t++ };
    else if (g < 3) out[id] = { activity: "workout", slot: "gym", index: g++ };
    else out[id] = { activity: "coffee", slot: "lounge", index: lounge++ };
  }
  return out;
}

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

const WORK_LINES: Record<AgentId, string[]> = {
  cutter: ["Tanggal ang 'uhm' dito", "Ang haba ng pause!", "Cut! Cut! Cut!"],
  formatter: ["9:16 tayo, boss!", "Blur background, ganda!", "Sakto sa phone 'to"],
  captioner: ["Ano daw sinabi niya?", "Tina-type ko na subs", "Laki ng font, kita agad"],
  music: ["Lagyan natin ng beat 🎵", "Hinaan ko pag may boses", "Vibes check..."],
  photo: ["Konting saturation pa", "Ayan, ang linaw na!", "Crop natin sa 4:5"],
  reporter: ["Gagawa ako ng caption", "#fyp syempre", "Sinusulat ko report"],
};

const LINES: Record<Exclude<Activity, "working">, string[]> = {
  waiting: ["Next na ba ako?", "Ready na ako dito!", "Pasa mo na sakin!", "Hintay lang sa file"],
  done: ["Tapos na part ko ✓", "Kape muna tayo ☕", "Nice job, team!", "Ganda ng kuha ni boss"],
  tennis: ["Out yun!", "Game point!", "Lakas ng serve mo!", "Rematch tayo!"],
  workout: ["Isa pa! 💪", "Leg day ngayon", "10 reps pa", "Pawis na pawis na"],
  coffee: ["Wala pang upload si boss", "Kape kape muna ☕", "Chill muna tayo"],
};

export function lineFor(id: AgentId, activity: Activity): string {
  return activity === "working" ? pick(WORK_LINES[id]) : pick(LINES[activity]);
}

/** Two-line exchanges between crew members in the same mood. */
export const CONVOS: Record<"busy" | "idle", [string, string][]> = {
  busy: [
    ["Pasa mo sakin pag tapos ka", "Sige, malapit na!"],
    ["Ganda ng video ni boss ah", "Viral 'to for sure!"],
    ["May dead air pa ba?", "Wala na, malinis na!"],
  ],
  idle: [
    ["Uy, may bagong upload?", "Wala pa, laro muna tayo!"],
    ["Ganda ng output kanina", "Teamwork yan!"],
    ["Sino taya sa kape?", "Ikaw, natalo ka sa tennis!"],
    ["Workout ka rin mamaya?", "Oo, pagkatapos nito!"],
  ],
};

export { pick };
