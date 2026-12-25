import type { AstroIntegration } from "astro";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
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

const maker = [await readFile(fileURLToPath(import.meta.url)), JSON.stringify(sharp.versions)];
/** An image from an earlier build, when this file, sharp and every input are the same. */
async function kept(dir: string, inputs: (string | Buffer)[], make: () => Promise<Buffer>) {
  const hash = createHash("sha256");
  for (const part of [...maker, ...inputs]) hash.update(createHash("sha256").update(part).digest());
  const file = join(dir, hash.digest("hex").slice(0, 32));
  const old = await readFile(file).catch(() => undefined);
  if (old) return old;
  const made = await make();
  await mkdir(dir, { recursive: true });
  // Renamed into place, so a build that stops midway never leaves half an image.
  await writeFile(`${file}.${process.pid}`, made);
  await rename(`${file}.${process.pid}`, file);
  return made;
}
const publicShots = fileURLToPath(new URL("./public/shots/", import.meta.url));

// deploy.yml and preview.yml carry this folder from one deploy to the next.
const IMAGES = fileURLToPath(new URL("./node_modules/.cache/tastebase-images/", import.meta.url));
export function shareCopies(keep = IMAGES): AstroIntegration {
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
        for (let i = 0; i < files.length; i += 16) await Promise.all(files.slice(i, i + 16).map(async (f) => writeFile(join(shots, String(THUMB), f), await kept(keep, ["thumb", await readFile(join(shots, f))], () => thumb(join(shots, f))))));
        logger.info(`Wrote ${files.length} card-sized screenshots.`);
        if (process.env.TB_LOCAL_BUILD) return;
        const fonts = [
          { name: "Inter", data: await font(400), weight: 400 as const },
          { name: "Inter", data: await font(600), weight: 600 as const },
        ];
        const png = (path: string) => sharp(path).resize(1240, 776, { fit: "cover", position: "top" }).png().toBuffer();
        const uri = (image: Buffer) => `data:image/png;base64,${image.toString("base64")}`;
        // satori decodes the whole image to read its size, so it lays the card out with an empty one of the same size.
        const blank = uri(await sharp({ create: { width: 1240, height: 776, channels: 3, background: C.bg } }).png().toBuffer());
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
              const shot = meta.shot && join(root, meta.shot);
              const bytes = shot ? await readFile(shot).catch(() => undefined) : undefined;
              const svg = await satori(card(meta.title.replace(/ · tastebase$/, ""), meta.description, bytes && blank), { width: W, height: H, fonts });
              const jpeg = await kept(keep, ["card", svg, bytes ?? ""], async () => sharp(Buffer.from(bytes ? svg.replaceAll(blank, uri(await png(shot!))) : svg)).jpeg({ quality: 82, mozjpeg: true }).toBuffer());
              const out = join(root, og);
              await mkdir(dirname(out), { recursive: true });
              await writeFile(out, jpeg);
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
