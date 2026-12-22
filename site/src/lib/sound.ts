import { useSyncExternalStore } from "react";

const KEY = "tb-sound";
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const stored = () => {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
};

let ctx: AudioContext | undefined;
const audio = () => {
  if (!stored() || quiet() || typeof AudioContext === "undefined") return;
  ctx ??= new AudioContext();
  if (ctx.state !== "running") void ctx.resume();
  return ctx;
};

function tone(freq: number, dur: number, gain: number, glide = 0.8, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
let step = 0, lastSelect = 0, lastKey = 0;
const cues = {
  tap: () => tone(640, 0.06, 0.06, 0.75),
  select: () => {
    const now = performance.now();
    if (now - lastSelect > 1200) step = 0;
    lastSelect = now;
    tone(PENTA[step++ % PENTA.length]!, 0.09, 0.05, 0.9);
  },
  toggle: () => tone(760, 0.07, 0.05, 1.25),
  close: () => tone(560, 0.07, 0.05, 0.8),
  navigate: () => (tone(783.99, 0.09, 0.035, 1), tone(1046.5, 0.12, 0.035, 1, 0.06)),
  type: () => {
    const now = performance.now();
    if (now - lastKey < 45) return;
    lastKey = now;
    tone(1000, 0.04, 0.03, 0.9);
  },
  ready: () => tone(1046.5, 0.14, 0.05, 1),
  warning: () => tone(440, 0.14, 0.05, 0.9),
} as const;
export type Cue = keyof typeof cues;
const isCue = (c: string | null | undefined): c is Cue => !!c && c in cues;

const subscribe = (fn: () => void) => (addEventListener("tb:sound", fn), () => removeEventListener("tb:sound", fn));
export const useSound = () => useSyncExternalStore(subscribe, stored, () => false);

export function startSound() {
  document.addEventListener("click", (e) => {
    const c = (e.target as Element).closest?.("[data-sound]")?.getAttribute("data-sound");
    if (isCue(c) && c !== "type") cues[c]();
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key.length === 1 || e.key === "Backspace") && (e.target as Element).closest?.('[data-sound="type"]')) cues.type();
  });
}

export function setSound(on: boolean) {
  try {
    on ? localStorage.setItem(KEY, "on") : localStorage.removeItem(KEY);
  } catch {}
  dispatchEvent(new Event("tb:sound"));
  if (on) cues.toggle(); // from the click that switched it on, so the browser lets audio start
}

export const cue = (name: Cue) => cues[name]();
