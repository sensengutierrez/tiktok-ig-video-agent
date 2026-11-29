import type { Lang } from "./crew";

/**
 * Agents speak their lines with a real text-to-speech voice, free and on the device:
 * - inside the Android app: Android's own TextToSpeech (via the AgentVoice bridge), which has Filipino voices
 * - in a browser: the Web Speech API
 * If something is still being said, a new line is skipped so voices never pile up.
 */
interface NativeVoice {
  speak(text: string, lang: string, pitch: number, rate: number, voice: number): void;
  stop(): void;
}

declare global {
  interface Window {
    AgentVoice?: NativeVoice;
  }
}

const LOCALES: Record<Lang, string[]> = { tl: ["fil", "tl"], en: ["en"] };

function webVoices(lang: Lang): SpeechSynthesisVoice[] {
  const all = speechSynthesis.getVoices();
  const want = LOCALES[lang];
  return all
    .filter((v) => want.some((w) => v.lang.toLowerCase().startsWith(w)))
    .sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
}

export function speak(text: string, lang: Lang, pitch: number, rate: number, voice: number): void {
  if (window.AgentVoice) {
    window.AgentVoice.speak(text, lang, pitch, rate, voice);
    return;
  }
  if (!("speechSynthesis" in window)) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) return;
  const u = new SpeechSynthesisUtterance(text);
  const voices = webVoices(lang);
  if (voices.length) u.voice = voices[voice % voices.length];
  u.lang = lang === "tl" ? "fil-PH" : "en-US";
  u.pitch = pitch;
  u.rate = rate;
  u.volume = 0.9;
  speechSynthesis.speak(u);
}

export function stopSpeaking(): void {
  window.AgentVoice?.stop();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

// Some browsers load the voice list late.
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
