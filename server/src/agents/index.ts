import type { Agent, MediaKind } from "../types.js";
import { captioner } from "./captioner.js";
import { cutter } from "./cutter.js";
import { formatter } from "./formatter.js";
import { music } from "./music.js";
import { photo } from "./photo.js";
import { reporter } from "./reporter.js";

/** Run order. Each agent's output file is the next agent's input. */
export const AGENTS: Agent[] = [cutter, formatter, captioner, music, photo, reporter];

export const agentsFor = (kind: MediaKind) => AGENTS.filter((a) => a.appliesTo.includes(kind));
