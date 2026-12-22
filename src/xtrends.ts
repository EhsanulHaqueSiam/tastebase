import type { Library } from "./registry/schema.ts";

export const X_KEY = "x:v1";

export const xAccounts = [
  "emilkowalski", "shadcn", "pacocoursey", "mattgperry", "dillionverma", "manuarora", "lochieaxon", "jakubantalik",
  "ibelick", "raunofreiberg", "jh3yy", "steventey", "aidenybai", "rauchg", "greensock", "rive_app",
];

export type XPost = { text: string; url: string; likes: number; created: string };
export type XTrends = { updatedAt: string; libs: Record<string, { posts: number; likes: number; top: string }> };

const COMMON = new Set(["motion", "arc", "rive", "ding", "pele", "sonner", "base ui", "lucide", "swiper", "tiptap"].map((s) => s.toLowerCase()));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const host = (u: string) => new URL(u).host.replace(/^www\./, "");

const word = (s: string) => new RegExp(`(^|[^a-z0-9@/])${escape(s)}($|[^a-z0-9])`);

export function xMatchers(l: Library): RegExp[] {
  const name = l.name.toLowerCase();
  const common = COMMON.has(name) || name.length < 4;
  const exact = [l.url && host(l.url) !== "github.com" && host(l.url), l.repo?.replace(/^https:\/\/github\.com\//, "")].filter((x): x is string => !!x);
  const pkg = l.npm?.toLowerCase();
  return [
    ...exact.map((t) => new RegExp(escape(t.toLowerCase()))),
    ...(pkg ? [common ? new RegExp(`(npm i|npm install|pnpm add|yarn add|bun add) ${escape(pkg)}($|[^a-z0-9])`) : word(pkg)] : []),
    ...(common ? [] : [word(name)]),
  ];
}

export function scoreX(posts: XPost[], libs: Library[], now = new Date()): XTrends {
  const since = now.getTime() - 7 * 864e5;
  const seen = new Set<string>();
  const matchers = libs.filter((l) => !l.partOf).map((l) => [l.id, xMatchers(l)] as const);
  const out: XTrends["libs"] = {};
  for (const p of posts) {
    if (seen.has(p.url) || Date.parse(p.created) < since) continue;
    seen.add(p.url);
    const text = p.text.toLowerCase();
    for (const [id, ms] of matchers) {
      if (!ms.some((m) => m.test(text))) continue;
      const s = (out[id] ??= { posts: 0, likes: 0, top: p.url });
      const topLikes = posts.find((q) => q.url === s.top)?.likes ?? 0;
      s.posts++;
      s.likes += p.likes;
      if (p.likes > topLikes) s.top = p.url;
    }
  }
  return { updatedAt: now.toISOString(), libs: out };
}
