// A production copy on this machine: the site built as a deploy builds it, served by workerd (Cloudflare's own runtime)
// with a throwaway KV and D1 that hold one busy account. The perf tools and flows can then test real bundles, signed in
// too, without deploying a stage or spending its quota.
//   pnpm serve                build, serve, print the URL, run until Ctrl+C
//   pnpm serve --no-build     serve the last build
//   pnpm serve --port 1400    where to listen (1400 by default)
// Writes bench-results/local.json (URL, session cookie, agent key), which the other tools read as `local`:
//   pnpm bench local · pnpm load local · pnpm agent local
import * as AstroFramework from "@alchemy.run/frontend-frameworks/astro";
import cloudflare from "@alchemy.run/frontend-frameworks/astro/cloudflare";
import * as Bindings from "@alchemy.run/cloudflare-runtime/core/bindings";
import { Runtime } from "@alchemy.run/cloudflare-runtime/core/Runtime";
import type { Module } from "@alchemy.run/cloudflare-runtime/core/RuntimeWorker";
import { layerRuntime } from "@alchemy.run/cloudflare-runtime/core/RuntimeServices";
import * as Credentials from "@distilled.cloud/cloudflare/Credentials";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { join, relative } from "node:path";
import { brotliCompress, constants } from "node:zlib";
import { LOCAL, type Target } from "./target.ts";
import { busyAccount } from "./busy-account.ts";

const root = join(import.meta.dirname, ".."), site = join(root, "site"), dist = join(site, "dist");
const at = process.argv.indexOf("--port"), port = at < 0 ? 1400 : Number(process.argv[at + 1]);
const COMPAT = { compatibilityDate: "2026-08-31", compatibilityFlags: ["nodejs_compat"] };

if (!process.argv.includes("--no-build") || !existsSync(join(dist, "server"))) {
  const t = Date.now();
  process.env.TB_LOCAL_BUILD = "1"; // site/build.ts skips the share cards
  process.chdir(site); // Astro finds its config from the working directory
  await Effect.runPromise(
    Effect.gen(function* () {
      const astro = yield* AstroFramework.make({ root: site, target: cloudflare({ worker: { ...COMPAT, main: join(site, "src/worker.ts") }, sessions: false }) });
      yield* astro.build({ root: site });
    }).pipe(Effect.provide(NodeServices.layer)),
  );
  process.chdir(root);
  console.log(`built in ${((Date.now() - t) / 1000).toFixed(0)}s`);
}

const files = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
const modules: Module[] = files(join(dist, "server"))
  .filter((f) => /\.m?js$/.test(f))
  .map((f) => ({ name: relative(join(dist, "server"), f), type: "ESModule", content: readFileSync(f, "utf8") }));
const entry = modules.find((m) => /^entry\.m?js$/.test(m.name));
if (!entry) throw new Error(`no server entry in ${dist}/server; run pnpm serve without --no-build`);
// Only this copy has /__seed: the local D1 and KV can be written from inside the Worker alone.
const SEED = `import worker from "./${entry.name}";
export * from "./${entry.name}";
export default { ...worker, async fetch(req, env, ctx) {
  if (new URL(req.url).pathname !== "/__seed") return worker.fetch(req, env, ctx);
  const { sql, kv } = await req.json();
  for (let i = 0; i < sql.length; i += 50) await env.DB.batch(sql.slice(i, i + 50).map(([q, ...args]) => env.DB.prepare(q).bind(...args)));
  for (const [k, v] of Object.entries(kv)) await env.STATS.put(k, v);
  return new Response("ok");
} };`;

const secret = "local-only-secret-local-only-secret";
const account = await busyAccount(secret);
const migrations = readdirSync(join(root, "migrations")).sort().flatMap((f) => readFileSync(join(root, "migrations", f), "utf8").replace(/^\s*--.*$/gm, "").split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean));

/** Compresses as Cloudflare's edge does in front of a Worker, which workerd alone does not: page weight is most of a
 *  phone's load time. Each static file is compressed once. */
function edge(origin: URL) {
  const done = new Map<string, Buffer>();
  return createServer((req, res) => {
    const up = request({ host: origin.hostname, port: origin.port, path: req.url, method: req.method, headers: req.headers }, (from) => {
      const { "content-length": length, ...headers } = from.headers;
      const wants = /\bbr\b/.test(String(req.headers["accept-encoding"])) && /text|json|javascript|xml|svg/.test(from.headers["content-type"] ?? "");
      if (!wants || req.method === "HEAD") return void (res.writeHead(from.statusCode!, { ...headers, ...(length && { "content-length": length }) }), from.pipe(res));
      const chunks: Buffer[] = [];
      from.on("data", (c: Buffer) => chunks.push(c)).on("end", () => {
        const key = from.headers.etag && `${req.url} ${from.headers.etag}`;
        const send = (body: Buffer) => (key && done.set(key, body), res.writeHead(from.statusCode!, { ...headers, "content-encoding": "br", vary: "accept-encoding" }), res.end(body));
        const hit = key && done.get(key);
        if (hit) return send(hit);
        brotliCompress(Buffer.concat(chunks), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }, (e, body) => (e ? res.destroy(e) : send(body)));
      });
    });
    up.on("error", () => res.destroy());
    req.pipe(up);
  });
}

await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const runtime = yield* Runtime;
      const url = yield* runtime.start({
        name: "tastebase-local",
        ...COMPAT,
        modules: [{ name: "local-entry.mjs", type: "ESModule", content: SEED }, ...modules],
        assets: { directory: join(dist, "client"), headers: readFileSync(join(dist, "client/_headers"), "utf8") },
        bindings: [
          Bindings.KvNamespace.local({ binding: "STATS" }),
          Bindings.D1.local({ binding: "DB" }),
          Bindings.AnalyticsEngine.local("USAGE", "usage"),
          Bindings.AnalyticsEngine.local("VIEWS", "views"),
          ...Object.entries({ BETTER_AUTH_SECRET: secret, AUTH_GITHUB_ID: "local", AUTH_GITHUB_SECRET: "local", FORMS_FROM: "", FORMS_TO: "" }).map(([k, v]) => Bindings.Text.local(k, v)),
        ],
      });
      const seeded = yield* Effect.promise(() => fetch(`${url.origin}/__seed`, { method: "POST", body: JSON.stringify({ sql: [...migrations.map((m) => [m]), ...account.sql], kv: account.kv }) }));
      if (!seeded.ok) throw new Error(`seeding failed: ${seeded.status} ${yield* Effect.promise(() => seeded.text())}`);
      const front = edge(url), base = `http://127.0.0.1:${port}`;
      yield* Effect.callback<void, Error>((ok) => void front.once("error", (e) => ok(Effect.fail(e))).listen(port, "127.0.0.1", () => ok(Effect.void)));
      yield* Effect.addFinalizer(() => Effect.sync(() => front.close()));
      mkdirSync(join(root, "bench-results"), { recursive: true });
      writeFileSync(LOCAL, JSON.stringify({ base, cookie: account.cookie, key: account.key } satisfies Target));
      yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(LOCAL, { force: true })));
      console.log(`ready at ${base}`);
      yield* Effect.callback<void>((done) => {
        for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => done(Effect.void));
      });
    }),
  ).pipe(
    Effect.provide(layerRuntime({ api: { accountId: "local" } })),
    // Only bindings to real Cloudflare resources use credentials, and this copy has none.
    Effect.provide(Credentials.fromApiToken({ apiToken: Redacted.make("local") })),
    Effect.provide(FetchHttpClient.layer),
    Effect.provide(NodeServices.layer),
  ),
);
process.exit(0);
