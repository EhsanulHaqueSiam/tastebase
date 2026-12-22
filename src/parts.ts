import { dateChoice } from "./decisions.ts";
import type { Framework, Library } from "./registry/schema.ts";

export function shadcnSetup(want: string) {
  if (!/\bshadcn\b|components\.json/.test(want)) return;
  const existing = /\b(existing|installed|already|we use|we have|our|keep|preserve|using|on shadcn)\b|components\.json/.test(want);
  const base = /\bradix\b/.test(want) ? "radix" : /\breact aria\b/.test(want) ? "aria" : /\bbase ui\b/.test(want) ? "base" : undefined;
  const preset = want.match(/\b(nova|maia|vega|lyra|mira)\b/)?.[1];
  const trigger = base === "radix" ? "Use asChild on Radix triggers." : base === "aria" ? "Use React Aria trigger composition." : base === "base" ? "Use render on Base UI triggers." : "Match triggers to the installed primitives.";
  if (existing) return { init: "", note: `Keep components.json${preset ? " and the " + preset + " preset" : ""}. ${trigger}` };
  if (base || preset) return { init: `npx shadcn@latest init -b ${base ?? "base"} -p ${preset ?? "nova"}`, note: trigger };
}

// This copy-in registry ships multiple unrelated parts. Its example installs a destructive-action control.
export function seatMap(libs: Library[], framework: Framework, excluded: string) {
  if (/\b(?:kokonut|kokonutui|shadcn|tailwind|motion)\b/.test(excluded)) return;
  const kit = libs.find(l => l.id === "kokonut-ui" && l.frameworks.includes(framework) && l.parts?.free.includes("Seat Map"));
  if (!kit) return;
  return { ...kit, install: "npx shadcn@latest add @kokonutui/seat-map", usage: "<SeatMap taken={sold} accessible={wheelchairSpaces} onChange={setSeats} />" };
}

export function supportsDate(lib: Library) {
  if (lib.styling === "copy-in" && !["shadcn-ui", "intent-ui"].includes(lib.id)) return false;
  return lib.parts?.free.some(p => /^Date ?Picker$/i.test(p)) ?? lib.useFor.some(u => /date pickers?/i.test(u));
}

export function pickPart(lib: Library, want: string) {
  if (!dateChoice.test(want)) return lib;
  if (lib.id === "mantine") return { ...lib, install: lib.install + " @mantine/dates dayjs" };
  if (lib.id === "intent-ui")
    return { ...lib, install: "npx shadcn@latest add @intentui/date-picker" };
  if (lib.id === "shadcn-ui") {
    const setup = shadcnSetup(want);
    const init = setup?.init ?? lib.install.split(" && ")[0];
    return { ...lib, install: [init, "npx shadcn@latest add calendar popover"].filter(Boolean).join(" && ") };
  }
  return lib;
}
