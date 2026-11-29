import type { TaskStatus } from "../types";

export type AgentId = "cutter" | "formatter" | "captioner" | "music" | "photo" | "reporter";

export interface CrewMember {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  prop: string;
  station: { x: number; y: number; label: string };
}

/** Stations sit on two rows of the studio floor. Coordinates are in the HQ's 360x600 viewBox. */
export const CREW: CrewMember[] = [
  { id: "cutter", name: "Kat", role: "Cutter", color: "#ff4d6d", prop: "✂️", station: { x: 60, y: 300, label: "Cut Desk" } },
  { id: "formatter", name: "Frame", role: "Formatter", color: "#ffb020", prop: "📐", station: { x: 180, y: 300, label: "Frame Lab" } },
  { id: "captioner", name: "Subi", role: "Captioner", color: "#4dabf7", prop: "💬", station: { x: 300, y: 300, label: "Caption Booth" } },
  { id: "music", name: "Beat", role: "Music/SFX", color: "#9775fa", prop: "🎧", station: { x: 60, y: 430, label: "Sound Room" } },
  { id: "photo", name: "Pixie", role: "Photo Enhancer", color: "#38d9a9", prop: "📷", station: { x: 180, y: 430, label: "Photo Studio" } },
  { id: "reporter", name: "Repa", role: "Reporter", color: "#f783ac", prop: "📝", station: { x: 300, y: 430, label: "Report Desk" } },
];

export type Activity = "working" | "waiting" | "done" | "tennis" | "workout" | "coffee";

export interface Placement {
  x: number;
  y: number;
  activity: Activity;
  /** Which way the character faces (-1 left, 1 right) */
  face: 1 | -1;
}

const TENNIS = [
  { x: 38, y: 150, face: 1 as const },
  { x: 178, y: 150, face: -1 as const },
];
const GYM = [
  { x: 238, y: 150 },
  { x: 282, y: 150 },
  { x: 326, y: 150 },
];
const LOUNGE = [
  { x: 92, y: 550 },
  { x: 132, y: 550 },
  { x: 172, y: 550 },
  { x: 212, y: 550 },
  { x: 252, y: 550 },
  { x: 292, y: 550 },
];

/**
 * Decide where each crew member is and what they're doing.
 * tasks: status per agent for the job being worked on, or empty when HQ is idle.
 */
export function placeCrew(tasks: Partial<Record<AgentId, TaskStatus>>, jobActive: boolean): Record<AgentId, Placement> {
  const out = {} as Record<AgentId, Placement>;
  const offDuty: CrewMember[] = [];
  let lounge = 0;

  for (const c of CREW) {
    const status = tasks[c.id];
    if (jobActive && (status === "running" || status === "queued")) {
      out[c.id] = {
        x: c.station.x - 18,
        y: c.station.y + 38,
        activity: status === "running" ? "working" : "waiting",
        face: 1,
      };
    } else if (jobActive && status) {
      out[c.id] = { ...LOUNGE[lounge++ % LOUNGE.length], activity: "done", face: lounge % 2 ? 1 : -1 };
    } else {
      offDuty.push(c);
    }
  }

  // Off-duty crew: two play tennis, up to three work out, the rest get coffee.
  // While a job runs, nobody plays tennis on the clock, so off-duty crew just work out or get coffee.
  let t = 0;
  let g = 0;
  for (const c of offDuty) {
    if (!jobActive && t < TENNIS.length && offDuty.length >= 2) {
      out[c.id] = { ...TENNIS[t++], activity: "tennis" };
    } else if (g < GYM.length) {
      out[c.id] = { ...GYM[g++], activity: "workout", face: 1 };
    } else {
      out[c.id] = { ...LOUNGE[lounge++ % LOUNGE.length], activity: "coffee", face: -1 };
    }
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
