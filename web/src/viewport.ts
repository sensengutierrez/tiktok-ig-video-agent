/**
 * Decides phone/landscape layout from the real screen size, in JS, instead of CSS media queries.
 *
 * The Android app's WebView can keep answering CSS `orientation`/`max-height` queries with the
 * landscape size after the phone is turned back to portrait, so the HQ kept the landscape layout
 * (agent list down the right side covering the office, and an empty strip at the bottom).
 * The app now tells the page its true size (window.__appViewport), and we size the HQ from it.
 *
 * Classes on <html>: `land` (phone on its side), `portrait`, `narrow` (≤520px), `wide` (≥900px).
 * CSS variables: --app-w / --app-h (the visible size in CSS px).
 */
declare global {
  interface Window {
    __appViewport?: { w: number; h: number };
  }
}

function measure(): { w: number; h: number } {
  const a = window.__appViewport;
  if (a && a.w > 0 && a.h > 0) return a;
  return { w: window.innerWidth, h: window.innerHeight };
}

let last = "";
export function applyViewport() {
  const { w, h } = measure();
  if (!w || !h) return;
  const key = `${w}x${h}`;
  if (key === last) return;
  last = key;
  const root = document.documentElement;
  root.style.setProperty("--app-w", `${w}px`);
  root.style.setProperty("--app-h", `${h}px`);
  root.classList.toggle("land", w > h && h <= 540);
  root.classList.toggle("portrait", h >= w);
  root.classList.toggle("narrow", w <= 520);
  root.classList.toggle("wide", w >= 900);
  // Let the HQ refit its camera to the new layout.
  window.dispatchEvent(new Event("resize"));
}

export function watchViewport() {
  applyViewport();
  const later = () => {
    applyViewport();
    // Some WebViews report the new size a moment after turning.
    for (const ms of [150, 500, 1200]) setTimeout(applyViewport, ms);
  };
  window.addEventListener("resize", applyViewport);
  window.addEventListener("orientationchange", later);
  window.addEventListener("appviewport", later);
  window.visualViewport?.addEventListener("resize", applyViewport);
  new ResizeObserver(applyViewport).observe(document.documentElement);
}
