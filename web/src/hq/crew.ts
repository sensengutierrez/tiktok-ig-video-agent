import type { TaskStatus } from "../types";

export type AgentId = "cutter" | "formatter" | "captioner" | "music" | "photo" | "reporter";

export type Lang = "tl" | "en";

export interface CrewMember {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  prop: string;
  station: string;
  /** The language this agent speaks. */
  lang: Lang;
  /** Voice pitch and speed, so each one sounds different. */
  pitch: number;
  rate: number;
}

/** Desk index = position in this list. */
export const CREW: CrewMember[] = [
  { id: "cutter", name: "Kat", role: "Cutter", color: "#ff4d6d", prop: "✂️", station: "Cut Desk", lang: "tl", pitch: 1.15, rate: 1.0 },
  { id: "formatter", name: "Frame", role: "Formatter", color: "#ffb020", prop: "📐", station: "Frame Lab", lang: "en", pitch: 0.9, rate: 1.0 },
  { id: "captioner", name: "Subi", role: "Captioner", color: "#4dabf7", prop: "💬", station: "Caption Booth", lang: "tl", pitch: 1.3, rate: 1.05 },
  { id: "music", name: "Beat", role: "Music/SFX", color: "#9775fa", prop: "🎧", station: "Sound Room", lang: "en", pitch: 0.8, rate: 0.95 },
  { id: "photo", name: "Pixie", role: "Photo Enhancer", color: "#38d9a9", prop: "📷", station: "Photo Studio", lang: "tl", pitch: 1.05, rate: 1.0 },
  { id: "reporter", name: "Repa", role: "Reporter", color: "#f783ac", prop: "📝", station: "Report Desk", lang: "en", pitch: 1.2, rate: 1.0 },
];

export type Activity = "working" | "waiting" | "done" | "tennis" | "workout" | "coffee" | "present" | "watch";
export type SlotKind = "desk" | "tennis" | "gym" | "lounge" | "stage" | "audience";

export interface Placement {
  activity: Activity;
  slot: SlotKind;
  index: number;
}

export const ACTIVITY_LABEL: Record<Activity, string> = {
  working: "Nagtatrabaho",
  waiting: "Naghahanda, susunod na",
  done: "Tapos na, nagkakape",
  tennis: "Naglalaro ng tennis",
  workout: "Nagwo-workout",
  coffee: "Nagkakape",
  present: "Nagtuturo sa big screen",
  watch: "Nanonood",
};

/** Pixie stands in front of the big screen and walks everyone through it. */
export const PRESENTER: AgentId = "photo";

/**
 * Decide where each crew member goes and what they do.
 * tasks: status per agent for the job being worked on, or empty when HQ is idle.
 */
export function placeCrew(tasks: Partial<Record<AgentId, TaskStatus>>, jobActive: boolean): Record<AgentId, Placement> {
  const out = {} as Record<AgentId, Placement>;

  if (jobActive) {
    // Everyone has something to do: the agent on the file works, the next ones get ready at their
    // desks, and whoever is free gathers at the big screen while one of them presents the progress.
    const free: AgentId[] = [];
    CREW.forEach((c, desk) => {
      const status = tasks[c.id];
      if (status === "running") out[c.id] = { activity: "working", slot: "desk", index: desk };
      else if (status === "queued") out[c.id] = { activity: "waiting", slot: "desk", index: desk };
      else free.push(c.id);
    });
    const presenter = free.includes(PRESENTER) ? PRESENTER : free[0];
    let seat = 0;
    for (const id of free) {
      out[id] = id === presenter ? { activity: "present", slot: "stage", index: 0 } : { activity: "watch", slot: "audience", index: seat++ };
    }
    return out;
  }

  // No job: Pixie shares tips on the big screen; two play tennis, up to three work out, the rest get coffee.
  out[PRESENTER] = { activity: "present", slot: "stage", index: 0 };
  const offDuty = CREW.map((c) => c.id).filter((id) => id !== PRESENTER);
  let t = 0;
  let g = 0;
  let lounge = 0;
  for (const id of offDuty) {
    if (t < 2) out[id] = { activity: "tennis", slot: "tennis", index: t++ };
    else if (g < 3) out[id] = { activity: "workout", slot: "gym", index: g++ };
    else out[id] = { activity: "coffee", slot: "lounge", index: lounge++ };
  }
  return out;
}

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

// What they say, written the way people normally talk: plain Tagalog or plain English, no slang.
// Each agent speaks their own language (see CREW[].lang).

const WORK_LINES: Record<AgentId, string[]> = {
  cutter: ["Tinatanggal ko na ang mahahabang pause.", "May tahimik na bahagi dito, puputulin ko.", "Mas mabilis na ang takbo ng video."],
  formatter: ["Resizing this to nine by sixteen.", "Adding a soft blurred background.", "This will fit a phone screen nicely."],
  captioner: ["Isinusulat ko na ang subtitles.", "Pinapakinggan ko ang sinasabi niya.", "Malalaki ang letra para madaling basahin."],
  music: ["Adding some background music.", "I'll lower the music when someone talks.", "Checking that the volume sounds right."],
  photo: ["Inaayos ko ang kulay at liwanag.", "Ayan, mas malinaw na ang larawan.", "I-crop ko ito para sa Instagram."],
  reporter: ["Writing the caption for this post.", "Picking the best hashtags.", "Putting the report together."],
};

const LINES: Record<Exclude<Activity, "working">, Record<Lang, string[]>> = {
  waiting: {
    tl: ["Ako na ba ang susunod?", "Handa na ako dito.", "Hinihintay ko pa ang file.", "Ipasa mo na lang sa akin pagkatapos."],
    en: ["Am I up next?", "Ready when you are.", "Still waiting for the file.", "Send it over when you're done."],
  },
  done: {
    tl: ["Tapos na ang bahagi ko.", "Magkape muna tayo.", "Ang ganda ng kinalabasan."],
    en: ["My part is done.", "Time for a coffee.", "That turned out really well."],
  },
  tennis: {
    tl: ["Ang lakas ng serve mo!", "Labas ang bola.", "Isa pang laro?", "Game point na."],
    en: ["Nice serve!", "That one was out.", "One more game?", "Game point."],
  },
  workout: {
    tl: ["Isa pa, kaya mo yan.", "Sampung ulit pa.", "Sabayan natin ang nasa TV.", "Pinagpapawisan na ako."],
    en: ["One more rep.", "Ten more to go.", "Let's follow the video.", "I'm really sweating now."],
  },
  present: {
    tl: ["Tingnan ninyo ang big screen.", "Dito makikita kung ilang porsyento na tayo.", "Ito ang ginagawa ngayon sa video.", "Malapit na tayong matapos, konting tiis.", "Tip: unahin ang pinakamagandang eksena sa unang segundo."],
    en: ["Take a look at the big screen.", "This shows how far along we are.", "Here is what's happening to the video.", "We're almost done.", "Tip: show the best moment in the first second."],
  },
  watch: {
    tl: ["Ang bilis ng progress.", "Ang ganda ng kinalalabasan.", "Ayos, malapit na.", "Ako na ang susunod pagkatapos nito."],
    en: ["That's moving fast.", "It's looking really good.", "Nice, almost there.", "Great explanation, thanks."],
  },
  coffee: {
    tl: ["Wala pang bagong upload.", "Magpahinga muna tayo sandali.", "Masarap ang kape ngayon."],
    en: ["No new uploads yet.", "Let's take a short break.", "This coffee is good."],
  },
};

export const langOf = (id: AgentId): Lang => CREW.find((c) => c.id === id)?.lang ?? "en";

export function lineFor(id: AgentId, activity: Activity): string {
  return activity === "working" ? pick(WORK_LINES[id]) : pick(LINES[activity][langOf(id)]);
}

type Said = Record<Lang, string>;

/** Two-line exchanges. Each person answers in their own language. */
export const CONVOS: Record<"busy" | "idle", [Said, Said][]> = {
  busy: [
    [{ tl: "Ipasa mo sa akin pagkatapos mo.", en: "Pass it to me when you're done." }, { tl: "Sige, malapit na ako.", en: "Sure, almost done." }],
    [{ tl: "Maganda ang video ngayon.", en: "This video looks great." }, { tl: "Oo, siguradong magugustuhan ito.", en: "Yes, people will love it." }],
    [{ tl: "May tahimik pa bang bahagi?", en: "Any silent parts left?" }, { tl: "Wala na, malinis na.", en: "None, it's all clean now." }],
  ],
  idle: [
    [{ tl: "May bagong upload na ba?", en: "Any new uploads?" }, { tl: "Wala pa, maglaro muna tayo.", en: "Not yet, let's play for now." }],
    [{ tl: "Maganda ang ginawa natin kanina.", en: "We did good work earlier." }, { tl: "Dahil sa pagtutulungan natin.", en: "That's what teamwork does." }],
    [{ tl: "Sino ang manlilibre ng kape?", en: "Who's buying coffee?" }, { tl: "Ikaw, natalo ka sa tennis.", en: "You are. You lost at tennis." }],
    [{ tl: "Mag-eehersisyo ka rin ba mamaya?", en: "Are you working out later?" }, { tl: "Oo, pagkatapos nito.", en: "Yes, right after this." }],
  ],
};

export { pick };
