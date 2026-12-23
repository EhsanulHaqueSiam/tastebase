import type { AstroIntegration } from "astro";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import { htmlToMarkdown, pageMeta } from "./src/lib/markdown.ts";
import { canonicalPath, markdownPath, ogImagePath, ORIGIN } from "./src/lib/site.ts";

const W = 1200, H = 630;
const C = { bg: "#000000", fg: "#f5f5f5", fg2: "#a1a1a6", fg3: "#8a8a90", line: "rgba(255,255,255,0.12)", blue: "#5b7cff" };

async function* htmlFiles(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory() && e.name !== "_astro") yield* htmlFiles(p);
    else if (e.name.endsWith(".html")) yield p;
  }
}

const font = (weight: 400 | 600) => readFile(createRequire(import.meta.url).resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`));

const mark = (size: number) =>
  h("svg", { width: size, height: size, viewBox: "0 0 100 100" }, h("path", { d: "M44 18V64Q44 80 60 80H68M28 40H64", fill: "none", stroke: C.fg, strokeWidth: 13, strokeLinecap: "round" }), h("circle", { cx: 76, cy: 24, r: 7.5, fill: C.blue }));

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function card(title: string, description: string, shot?: string): ReactNode {
  const wide = !shot;
  return h(
    "div",
    { style: { width: W, height: H, display: "flex", background: C.bg, color: C.fg, fontFamily: "Inter", position: "relative" } },
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", padding: "64px 0 56px 72px", width: wide ? W - 144 : 560, height: H } },
      h("div", { style: { display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 600, letterSpacing: -0.6 } }, mark(34), "tastebase"),
      h("div", { style: { display: "flex", marginTop: wide ? 110 : 84, fontSize: wide ? 84 : 60, fontWeight: 600, lineHeight: 1.04, letterSpacing: wide ? -3 : -2 } }, clip(title, wide ? 60 : 48)),
      h("div", { style: { display: "flex", marginTop: 24, fontSize: wide ? 32 : 27, lineHeight: 1.35, color: C.fg2 } }, clip(description, wide ? 150 : 120)),
    ),
    h("div", { style: { display: "flex", position: "absolute", left: 72, bottom: 52, fontSize: 22, color: C.fg3 } }, new URL(ORIGIN).host),
    shot &&
      h("img", { src: shot, width: 620, height: 388, style: { position: "absolute", left: 624, top: 121, borderRadius: 18, border: `1px solid ${C.line}`, objectFit: "cover", objectPosition: "top" } }),
  );
}

const THUMB = 720;
const thumb = (src: string) => sharp(src).resize(THUMB).webp({ quality: 70 }).toBuffer();
async function keptThumb(src: string) {
  if (!process.env.TB_LOCAL_BUILD) return thumb(src);
  const dir = fileURLToPath(new URL("./node_modules/.cache/tastebase-thumbs/", import.meta.url));
  const file = join(dir, `${createHash("sha256").update(await readFile(src)).digest("hex").slice(0, 24)}.webp`);
  const kept = await readFile(file).catch(() => undefined);
  if (kept) return kept;
  const made = await thumb(src);
  await mkdir(dir, { recursive: true });
  await writeFile(file, made);
  return made;
}
const publicShots = fileURLToPath(new URL("./public/shots/", import.meta.url));

export function shareCopies(): AstroIntegration {
  return {
    name: "tastebase:share-copies",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const m = req.url?.match(/^\/shots\/720\/([\w.-]+\.webp)(\?|$)/);
          if (!m) return next();
          thumb(join(publicShots, m[1]!)).then((buf) => (res.setHeader("content-type", "image/webp"), res.end(buf)), () => next());
        });
      },
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const shots = join(root, "shots");
        const files = (await readdir(shots)).filter((f) => f.endsWith(".webp"));
        await mkdir(join(shots, String(THUMB)), { recursive: true });
        for (let i = 0; i < files.length; i += 16) await Promise.all(files.slice(i, i + 16).map(async (f) => writeFile(join(shots, String(THUMB), f), await keptThumb(join(shots, f)))));
        logger.info(`Wrote ${files.length} card-sized screenshots.`);
        if (process.env.TB_LOCAL_BUILD) return;
        const fonts = [
          { name: "Inter", data: await font(400), weight: 400 as const },
          { name: "Inter", data: await font(600), weight: 600 as const },
        ];
        const shotUri = async (path: string) => {
          const png = await sharp(join(root, path)).resize(1240, 776, { fit: "cover", position: "top" }).png().toBuffer().catch(() => undefined);
          return png && `data:image/png;base64,${png.toString("base64")}`;
        };
        const pages: string[] = [];
        for await (const file of htmlFiles(root)) pages.push(file);
        let cards = 0;
        for (let i = 0; i < pages.length; i += 8)
          await Promise.all(
            pages.slice(i, i + 8).map(async (file) => {
              const path = canonicalPath(`/${relative(root, file)}`);
              const html = await readFile(file, "utf8");
              const meta = pageMeta(html);
              const og = ogImagePath(path);
              if (!meta.image || new URL(meta.image).pathname !== og) return;
              await writeFile(join(root, markdownPath(path)), htmlToMarkdown(html, ORIGIN));
              const svg = await satori(card(meta.title.replace(/ · tastebase$/, ""), meta.description, meta.shot && (await shotUri(meta.shot))), { width: W, height: H, fonts });
              const out = join(root, og);
              await mkdir(dirname(out), { recursive: true });
              await sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toFile(out);
              cards++;
            }),
          );
        logger.info(`Wrote ${cards} share cards and Markdown copies.`);
      },
    },
  };
}

export function accountAssets(): AstroIntegration {
  const files = new Set<string>();
  return {
    name: "tastebase:account-assets",
    hooks: {
      "astro:config:setup": ({ addClientDirective }) => {
        addClientDirective({ name: "shell", entrypoint: new URL("./src/lib/shell.ts", import.meta.url) });
      },
      "astro:build:setup": ({ updateConfig }) => {
        updateConfig({ plugins: [{
          name: "tastebase:account-imports",
          applyToEnvironment: env => env.name === "client",
          generateBundle(_, bundle) {
            files.clear();
            const visit = (name: string) => {
              const chunk = bundle[name];
              if (files.has(name) || chunk?.type !== "chunk") return;
              files.add(name);
              chunk.imports.forEach(visit);
            };
            for (const chunk of Object.values(bundle)) {
              if (chunk.type === "chunk" && chunk.moduleIds.some(id => id.endsWith("/components/Account.tsx"))) visit(chunk.fileName);
            }
          },
        }] });
      },
      "astro:build:generated": async ({ dir }) => {
        if (!files.size) throw new Error("No account entry in the client bundle");
        const file = new URL("account.html", dir);
        const html = await readFile(file, "utf8");
        const links = [...files].map(name => `<link rel="modulepreload" href="/${name}">`).join("");
        await writeFile(file, html.replace("</head>", links + "</head>"));
      },
    },
  };
}
