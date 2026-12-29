import { decisions, matchesSeatMap, noInstall } from "./decisions.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { CAPTURE_TOOL, captureAnswer, type CaptureRunner } from "./capture.ts";
import { z } from "zod";
import { detectFramework, detectLooks, kitParts, negations, pick, plan, planLook, stillWanted, words, type Plan, type Scored } from "./engine.ts";
import { formatIntegrations, formatLibrary, formatLook, formatLooks, formatPick, formatPlan, formatResources, formatTrending, SITE, siteRules } from "./format.ts";
import { siteTypes } from "./registry/index.ts";
import { agentResourceKinds, isResourceKind, resources } from "./registry/resources.ts";
import { frameworks, kinds, type Aesthetic, type Framework, type Library } from "./registry/schema.ts";
import { MAX_REASON, partOf, partSlug, tasteActions, used, without, type Taste, type TasteAction } from "./taste.ts";

export type { Taste } from "./taste.ts";

export const SKILL_VERSION = "86b1a97";

export const INSTRUCTIONS = `Skip tastebase for copy edits, spelling fixes and backend work. Before designing UI, open the tastebase skill if available. Check the kit, CSS and lockfile. Call plan once for a page or pick for one job. Quote the user's brief, include the stack and pass the framework for non-React projects. An offline editor can import packages for later installation.
Use the user's reference first, then a connected Mobbin, Refero or Inspo account, then the plan's references. The plan includes type, colours and examples. Fetch more only if a missing API blocks you. For a font or colour question, get that category.
Reuse project and native controls. Respect dependency limits. Add missing behaviour with the recommended library and the project's package manager. Preserve accessibility and keep local style changes local.
Compare working screens with the reference at desktop width and 390px. Check keyboard access, error recovery and reduced motion. Follow the look's rules for type, spacing and colour. Keep one focal point.
Call trending for popularity changes. Save explicit cross-project preferences with taste. Choose use or depends with a short reason, hide for "never recommend X" and off-look for "X clashes with this look".
Skill version ${SKILL_VERSION}. If yours differs, follow tastebase.design/llms.txt to update it.`;

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const VIEW_URI = "ui://tastebase/lib";
const VIEW = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}iframe{display:block;width:100%;height:480px;border:0;border-radius:12px}</style>
<iframe id="f" title="Live preview" hidden></iframe>
<script>
const post = (m) => parent.postMessage({ jsonrpc: "2.0", ...m }, "*");
addEventListener("message", (e) => {
  const m = e.data;
  if (!m || m.jsonrpc !== "2.0") return;
  if (m.id === 1 && m.result) post({ method: "ui/notifications/initialized", params: {} });
  if (m.method !== "ui/notifications/tool-result") return;
  const t = (m.params?.content ?? []).map((c) => c.text ?? "").join("\\n");
  const id = t.match(/^[^\\n]* \\(([a-z0-9.-]+)\\) https?:/)?.[1];
  const f = document.getElementById("f");
  if (id) (f.src = "${SITE}/embed/" + id), (f.hidden = false);
  post({ method: "ui/notifications/size-changed", params: { height: id ? 480 : 0 } });
});
post({ id: 1, method: "ui/initialize", params: { protocolVersion: "2026-01-26", appInfo: { name: "tastebase", version: "1" }, appCapabilities: {} } });
</script>`;

const SAVED: Record<TasteAction, (id: string, look?: string) => string> = {
  use: (id) => `Saved: prefer ${id} wherever it fits.`,
  depends: (id) => `Saved: ${id} is conditional. Check the user's reason when it comes up.`,
  hide: (id) => `Saved: ${id} is hidden; plan, pick and get leave it out from the next call.`,
  like: (id) => `Saved: ${id} is liked; it leads close calls in plan and pick.`,
  "off-look": (id, look) => `Saved: ${id} is left out under ${look} only and still offered for other looks.`,
  undo: (id) => `Saved: ${id} is offered again under every look, and no longer liked.`,
};
const kindIds = new Set<string>(kinds);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function tasteNotes(all: Library[], taste: Taste | undefined, t: string, look?: string) {
  const installs = (t.match(/(?:npm i|npm install|pnpm add|yarn add|bun add|pairs with:)[^|\n"]*/g) ?? []).join("\n");
  const named = (ids: Iterable<string>) =>
    [...ids].filter((id) => {
      const l = partOf(all, id)?.lib ?? all.find(x => x.id === id);
      const npm = l?.partOf && [l.partOf, all.find((x) => x.id === l.partOf)?.npm].includes(l.npm) ? undefined : l?.npm;
      return [l?.id ?? id, l?.name, npm].some((n) => n && new RegExp(`(?<![\\w.-])${esc(n)}(?![\\w-])`).test(kindIds.has(n) ? installs : t));
    });
  const them = (ids: string[]) => (ids.length > 1 ? "them" : "it");
  const hide = taste?.hide ?? new Set<string>();
  const hid = named([...hide, ...all.filter((l) => l.partOf && hide.has(l.partOf)).map((l) => l.id)]);
  const off = named(taste?.offLook?.get(look ?? "") ?? []).filter((id) => !hid.includes(id));
  return [hid.length && `the user hid ${hid.join(", ")}: never use ${them(hid)}`, off.length && `the user marked ${off.join(", ")} wrong for the ${look} look: do not use ${them(off)} here`].filter((l): l is string => !!l);
}

const withTasteNotes = (all: Library[], taste: Taste | undefined, t: string, look?: string) => [t, ...tasteNotes(all, taste, t, look)].join("\n");

function withVerdict(s: Scored, taste?: Taste): Scored {
  const v = taste?.verdicts?.get(s.lib.id);
  if (!v || s.why === "named in the brief") return s;
  if (v.verdict === "use") return { ...s, why: `the user's pick${v.reason ? `: ${v.reason}` : ""}` };
  return v.reason ? { ...s, caution: `the user says: ${v.reason}${s.caution ? `; ${s.caution}` : ""}` } : s;
}

export type PlanArgs = { brief: string; framework?: Framework; look?: string; feel?: string };

export function tastedPlan(all: Library[], looks: Aesthetic[], args: PlanArgs, taste?: Taste, libs = without(all, taste?.hide)): Plan {
  const opts = { framework: args.framework, look: args.look, feel: args.feel, like: taste?.like, use: used(taste), prefer: taste };
  const off = taste?.offLook?.size ? taste.offLook.get(planLook(libs, looks, args.brief, opts).look.id) : undefined;
  const p = plan(off ? without(libs, off) : libs, looks, args.brief, opts);
  return taste?.verdicts?.size ? { ...p, items: p.items.map((i) => ({ ...i, pick: i.pick && withVerdict(i.pick, taste) })) } : p;
}

export function planAnswer(all: Library[], looks: Aesthetic[], args: PlanArgs, taste?: Taste, onUse?: (id: string) => void, libs = without(all, taste?.hide)) {
  const p = tastedPlan(all, looks, args, taste, libs);
  p.items.forEach((i) => i.pick && onUse?.(i.pick.lib.id));
  taste?.log?.({ tool: "plan", ask: args.brief, look: p.look.id, picks: [...new Set(p.items.flatMap((i) => i.pick?.lib.id ?? []))] });
  return withTasteNotes(all, taste, formatPlan(p), p.look.id);
}

export function tastedPick(all: Library[], looks: Aesthetic[], need: string, args: { framework?: Framework; look?: string; limit?: number }, taste?: Taste, libs = without(all, taste?.hide)) {
  const named = args.look ?? detectLooks(looks, negations(need).want)[0]?.id;
  const saved = stillWanted(all, looks, need, taste);
  const look = looks.find((a) => a.id === (named ?? saved.look?.id));
  const framework = args.framework ?? detectFramework(negations(need).want) ?? saved.framework ?? "react";
  const off = taste?.offLook?.get(look?.id ?? "");
  const pool = off ? without(libs, off) : libs;
  const fits = pick(pool, need, { framework, look, like: taste?.like, use: used(taste), limit: args.limit }).map((s) => withVerdict(s, taste));
  return { fits, pool, look, framework, named: !!named };
}

// The hosted endpoint makes a server per request, so what never changes is made once.
const jsonSchemaValidator = new AjvJsonSchemaValidator();
const fw = z.enum(frameworks).optional().describe("Only libraries for this framework");
const lookArg = z.string().optional().describe("Look id (get looks lists them); detected from the brief when left out");
const inputs = {
  plan: z.object({
    brief: z.string().describe("What is being built, its look and the project's stack: 'iOS-feel habit tracker with charts, Vite + React + Tailwind'"),
    framework: fw,
    look: lookArg,
    feel: z.string().optional().describe("If the user names no look: 2-4 words for how it should feel to its audience, 'gentle, hopeful'"),
  }),
  pick: z.object({ need: z.string(), framework: fw, look: lookArg }),
  get: z.object({
    id: z.string().describe(`Library id ('vaul'), look id ('apple'), looks, or one of ${[...agentResourceKinds, "integrations"].join(", ")}`),
    query: z.string().optional().describe("Search words within a category ('serif editorial')"),
  }),
  trending: z.object({ kind: z.enum(kinds).optional(), framework: fw, trend: z.enum(["rising", "steady", "fading"]).optional() }),
  taste: z.strictObject({ id: z.string(), action: z.enum(tasteActions), look: z.string().optional(), reason: z.string().max(MAX_REASON).optional() }),
  capture: z.object({ url: z.string() }),
};

export function createServer(all: Library[], looks: Aesthetic[], version: string, onUse?: (id: string) => void, taste?: Taste, capture?: CaptureRunner, publicFeed?: () => Promise<Library[]>, onError?: (e: unknown) => void): McpServer {
  const libs = without(all, taste?.hide);
  const server = new McpServer({ name: "tastebase", version }, { instructions: INSTRUCTIONS, jsonSchemaValidator });
  // The SDK turns a tool's exception into an ordinary answer, so nothing above it would ever see the error.
  const told = <A extends unknown[], R>(run: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    try {
      return await run(...a);
    } catch (e) {
      onError?.(e);
      throw e;
    }
  };
  const byId = new Map(libs.map((l) => [l.id, l]));
  const lookById = new Map(looks.map((a) => [a.id, a]));
  const near = (id: string, ids: Iterable<string>) => [...ids].filter((k) => k.includes(id) || id.includes(k) || editDistance(k, id) <= 2).slice(0, 5);
  const readLook = (id?: string): { look?: string; note?: string } | undefined => {
    if (!id || lookById.has(id)) return { look: id };
    const [first, ...rest] = detectLooks(looks, `${id}, like ${id}`).map((a) => a.id);
    return first ? { look: first, note: `"${id}" is not a look id; read as ${first}${rest.length ? ` (or pass ${rest.slice(0, 2).join(" or ")})` : ""}\n` } : undefined;
  };
  const unknownLook = (id: string) => {
    const close = near(id, lookById.keys());
    return text(`Unknown look "${id}".${close.length ? ` Closest: ${close.join(", ")}.` : ""} get looks lists every id.`);
  };
  const reply = (t: string, look?: string) => text(withTasteNotes(all, taste, t, look));

  server.registerTool(
    "plan",
    {
      description: "Call once before building a page or screen. Get design rules, library picks, install commands and usage examples for the brief.",
      inputSchema: inputs.plan,
      annotations: { readOnlyHint: true },
    },
    told(async ({ brief, framework, look, feel }) => {
      const read = readLook(look);
      return read ? text((read.note ?? "") + planAnswer(all, looks, { brief, framework, look: read.look, feel }, taste, onUse, libs)) : unknownLook(look!);
    }),
  );

  server.registerTool(
    "pick",
    {
      description: "Find up to three libraries for one UI task, such as copy confirmation, a bottom sheet or a hero shader.",
      inputSchema: inputs.pick,
      annotations: { readOnlyHint: true },
    },
    told(async ({ need, framework, look: id }) => {
      const read = readLook(id);
      if (!read) return unknownLook(id!);
      const { fits, pool, look, framework: fw, named } = tastedPick(all, looks, need, { framework, look: read.look }, taste, libs);
      const lookId = look?.id;
      fits.forEach((s) => onUse?.(s.lib.id));
      taste?.log?.({ tool: "pick", ask: need, look: lookId, picks: fits.map((s) => s.lib.id) });
      if (noInstall(need) || (!fits.length && matchesSeatMap(negations(need).want))) return reply(decisions(need, fw).join("\n"), lookId);
      const parts = kitParts(pool, need, { framework: fw, look });
      const said = words(negations(need).want);
      const own = parts.find((p) => said.includes(words(p.lib.name)) || said.includes(words(p.lib.id.replace(/-ui$/, ""))));
      const lead = own ? `Your kit ships it: ${own.lib.id} (${own.part}). Use that; the rest only if it falls short.\n` : "";
      const mine = !named && look ? `look: ${look.id} (the user's saved look; pass look to change)\n` : "";
      return reply((read.note ?? "") + mine + lead + formatPick(fits, fits.length ? [] : parts, fw), lookId);
    }),
  );

  server.registerTool(
    "get",
    {
      description: "Pass a library ID for usage and alternatives, a look ID for design rules or 'looks' for all look IDs. Get build rules by site type or design resources by category.",
      inputSchema: inputs.get,
      annotations: { readOnlyHint: true },
      _meta: { ui: { resourceUri: VIEW_URI } },
    },
    told(async ({ id, query }) => {
      const l = byId.get(id);
      if (l) return onUse?.(l.id), reply(formatLibrary(l));
      const site = siteTypes.find((t) => t.id === id);
      if (site) return reply(`site: ${siteRules(site)}\npicks: ${JSON.stringify(site.picks)}`);
      if (isResourceKind(id)) return text(formatResources(id, taste?.hide, query));
      if (id === "integrations") return text(formatIntegrations());
      if (id === "looks") return text(formatLooks(looks));
      const a = lookById.get(id);
      if (a) return reply(formatLook(a), a.id);
      const close = near(id, [...byId.keys(), ...lookById.keys()]);
      return reply(`Unknown id "${id}".${close.length ? ` Did you mean: ${close.join(", ")}?` : ""}`);
    }),
  );

  server.registerResource("Library preview", VIEW_URI, { mimeType: "text/html;profile=mcp-app" }, async () => ({
    contents: [{ uri: VIEW_URI, mimeType: "text/html;profile=mcp-app", text: VIEW, _meta: { ui: { csp: { frameDomains: [SITE] } } } }],
  }));

  server.registerTool(
    "trending",
    {
      description: "Compare weekly GitHub star gains and two-week trends.",
      inputSchema: inputs.trending,
      annotations: { readOnlyHint: true },
    },
    told(async ({ kind, framework, trend }) => {
      const data = publicFeed ? await publicFeed() : libs;
      if (!data.length && publicFeed) return text("Trends unavailable offline. No current star counts.");
      return text(formatTrending(data.filter(l => (!kind || l.kind === kind) && (!framework || l.frameworks.includes(framework))), 10, trend));
    }),
  );

  server.registerTool(
    "taste",
    {
      description: "Save preferences across projects. Use, depends and like apply to libraries. For libraries and kit/part, hide everywhere or use off-look with a look ID. Give a reason for reviews. Undo clears all marks.",
      inputSchema: inputs.taste,
    },
    told(async ({ id, action, look, reason }) => {
      const lib = all.find((l) => l.id === id);
      const part = lib ? undefined : partOf(all, id);
      const resource = lib || part ? undefined : resources.find((r) => r.id === id);
      if (!lib && !part && !resource) {
        const [libId = ""] = id.split("/");
        const kit = id.includes("/") ? all.find((l) => l.id === libId) : undefined;
        const close = kit ? near(partSlug(id.slice(libId.length + 1)), [...(kit.parts?.free ?? []), ...(kit.parts?.paid ?? [])].map(partSlug)).map((s) => `${libId}/${s}`) : near(id, all.map((l) => l.id));
        return text(`Unknown id "${id}".${close.length ? ` Did you mean: ${close.join(", ")}?` : ""} A part is library/part, its name in lowercase with dashes.`);
      }
      if (look !== undefined && action !== "off-look") return text("Only off-look takes a look. Other actions apply everywhere.");
      if (reason !== undefined && (action === "like" || action === "undo")) return text("Only reviews take a reason.");
      if ((action === "use" || action === "depends") && !lib) return text("Only a whole library can be marked use or depends.");
      if (action === "like" && !lib) return text("Only a whole library can be liked; hide works for parts and resources too.");
      if (action === "off-look") {
        if (resource) return text("A resource has no look; hide it instead.");
        if (!look) return text("off-look needs the look id it clashes with; get looks lists them.");
        if (!lookById.has(look)) return unknownLook(look);
      }
      if (!taste?.save) {
        const now = action === "hide" ? ` Leave ${id} out for the rest of this chat.` : action === "off-look" ? ` Leave ${id} out under ${look} for the rest of this chat.` : "";
        return text(`Not saved: this connection has no tastebase agent key.${now} To keep it, the user signs in at ${SITE}, makes an agent key in their account and reconnects with it.`);
      }
      await taste.save(id, action, look, reason?.trim().replace(/\s+/g, " "));
      if (action === "off-look" && taste.hide.has(id)) return text(`No change: ${id} stays hidden under every look until undone.`);
      return text(SAVED[action](id, look));
    }),
  );

  if (capture)
    server.registerTool(
      "capture",
      {
        description: CAPTURE_TOOL.description,
        inputSchema: inputs.capture,
        annotations: CAPTURE_TOOL.annotations,
      },
      told(async ({ url }) => captureAnswer(capture, url)),
    );

  return server;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}
