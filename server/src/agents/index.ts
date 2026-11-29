import type { Agent, MediaKind } from "../types.js";
import { captioner } from "./captioner.js";
import { cutter } from "./cutter.js";
import { formatter } from "./formatter.js";
import { music } from "./music.js";
import { photo } from "./photo.js";
import { reporter } from "./reporter.js";

/**
 * Run order. Each agent's output file is the next agent's input.
 * Formatter goes first: it shrinks big phone videos (often 4K) to 1080 wide, so every later step
 * works on small frames. That keeps memory low on the free server and makes jobs faster.
 */
export const AGENTS: Agent[] = [formatter, cutter, captioner, music, photo, reporter];

/** A montage enhances its photos first, then the Formatter joins everything into one video. */
const MONTAGE_ORDER: Agent[] = [photo, formatter, music, reporter];

export const agentsFor = (kind: MediaKind) =>
  (kind === "montage" ? MONTAGE_ORDER : AGENTS).filter((a) => a.appliesTo.includes(kind));
