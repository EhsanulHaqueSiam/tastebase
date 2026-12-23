import { WebHaptics } from "web-haptics";

type Preset = "selection" | "light" | "success";
let h: WebHaptics | undefined;

// The iOS switch lives in <body>, which every client-side navigation replaces, so start a fresh one after each swap.
if (typeof document !== "undefined") document.addEventListener("astro:after-swap", () => (h?.destroy(), (h = undefined)));

export function haptic(preset: Preset) {
  if (!matchMedia("(pointer: coarse)").matches) return;
  (h ??= new WebHaptics()).trigger(preset).catch(() => {});
}
