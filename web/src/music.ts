/** "budots-bounce_128bpm.mp3" or "mine/My Song.mp3" -> a nice name for the list. */
export function trackTitle(name: string): string {
  return name
    .replace(/^mine\//, "")
    .replace(/\.\w+$/, "")
    .replace(/[_ ]*\d{2,3}\s*bpm/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
export const isMine = (name: string) => name.startsWith("mine/");
export const bpmOf = (name: string) => Number(name.match(/(\d{2,3})\s*bpm/i)?.[1]) || null;
