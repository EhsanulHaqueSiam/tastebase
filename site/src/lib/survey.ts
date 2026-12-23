import type { Swatch } from "../../../src/registry/schema.ts";

export type SurveyLook = { id: string; name: string; summary: string; swatch: Swatch; picks: string[] };
export type SurveyLib = { id: string; name: string; tagline: string };
export type SurveyData = { looks: SurveyLook[]; libs: SurveyLib[] };

export const SURVEY_KEY = "tastebase:survey";

export function follow(looks: SurveyLook[], liked: string[], n: number) {
  const from = looks.filter((l) => liked.includes(l.id));
  const lists = (from.length ? from : looks).map((l) => l.picks);
  const out = new Set<string>();
  for (let i = 0; out.size < n && lists.some((p) => i < p.length); i++)
    for (const p of lists) {
      const id = p[i];
      if (id && out.size < n) out.add(id);
    }
  return [...out];
}
