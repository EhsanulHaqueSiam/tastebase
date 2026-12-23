import type { Framework, Library } from "./registry/schema.ts";

export const MAX_REASON = 140;
export const tasteActions = ["use", "depends", "hide", "like", "off-look", "undo"] as const;
export type TasteAction = (typeof tasteActions)[number];

/** What the user said about one library, for their agent to follow. `use`: it leads its job wherever it fits, unless the
 *  brief says otherwise. `depends`: offered as usual, with their condition beside it. */
export type Verdict = { verdict: "use" | "depends"; reason: string };
export type Answer = { tool: "plan" | "pick"; ask: string; look?: string; picks: string[] };

/** `hide`: never offered. `like`: hearted, a slight lead in plan and pick. `verdicts`: by library id, newest first. `offLook`: look id -> ids never offered under
 *  that look. `look`, `framework`: the user's defaults, used only when the call and the brief name none. `save`: stores
 *  one change for the key's owner; absent without a key. `log`: keeps an answer in their activity; absent unless they
 *  turned that on. */
export type Taste = {
  hide: ReadonlySet<string>;
  like: ReadonlySet<string>;
  offLook?: ReadonlyMap<string, ReadonlySet<string>>;
  verdicts?: ReadonlyMap<string, Verdict>;
  look?: string;
  framework?: Framework;
  save?: (id: string, action: TasteAction, look?: string, reason?: string) => Promise<void>;
  log?: (a: Answer) => void;
};

export const used = (taste?: Taste): ReadonlySet<string> => new Set([...(taste?.verdicts ?? [])].flatMap(([id, v]) => (v.verdict === "use" ? [id] : [])));

export const partSlug = (part: string) => part.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function partOf(libs: readonly Library[], id: string) {
  const [libId, slug, extra] = id.split("/");
  const lib = slug && extra === undefined ? libs.find((l) => l.id === libId) : undefined;
  const part = lib && [...(lib.parts?.free ?? []), ...(lib.parts?.paid ?? [])].find((p) => partSlug(p) === slug);
  return part ? { lib: lib!, part } : undefined;
}

export function without(libs: Library[], hide: ReadonlySet<string> | undefined): Library[] {
  if (!hide?.size) return libs;
  const kits = new Set([...hide].flatMap((id) => (id.includes("/") ? [id.split("/")[0]] : [])));
  return libs.flatMap((l) => {
    if (hide.has(l.id) || (l.partOf && hide.has(l.partOf))) return [];
    const gone = l.parts && kits.has(l.id) ? [...l.parts.free, ...(l.parts.paid ?? [])].filter((p) => hide.has(`${l.id}/${partSlug(p)}`)) : [];
    if (!gone.length) return [l];
    const keep = (ps: string[]) => ps.filter((p) => !gone.includes(p));
    const alt = gone.map(partSlug).join("|");
    const slugs = new RegExp(`(?<=/)(${alt})(?![\\w-])`);
    const shows = (s: string) => slugs.test(s) || gone.some((p) => s.includes(p.replace(/\s+/g, "")));
    return [
      {
        ...l,
        parts: { free: keep(l.parts!.free), ...(l.parts!.paid && { paid: keep(l.parts!.paid) }) },
        install: l.install.replace(new RegExp(` (${alt})(?![\\w-])`, "g"), "").replace(slugs, "<part>").replace(/ add$/, " add <part>"),
        ...(shows(l.usage) && { usage: `(its example shows ${gone.join(", ")}, which the user does not want: follow the docs of the part you use)` }),
      },
    ];
  });
}
