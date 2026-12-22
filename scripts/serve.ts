// A production copy on this machine: the site built as a deploy builds it, served by workerd (Cloudflare's own runtime)
// with a throwaway KV and D1 that hold one busy account. The perf tools and flows can then test real bundles, signed in
// too, without deploying a stage or spending its quota.
//   pnpm serve                build, serve, print the URL, run until Ctrl+C
//   pnpm serve --no-build     serve the last build
//   pnpm serve --port 1400    where to listen (1400 by default); the next port is the same over HTTP/2, for the bench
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
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer, request, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from "node:http";
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from "node:http2";
import type { Server } from "node:net";
import { tmpdir } from "node:os";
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

/** Stands in for Cloudflare's edge in front of the Worker, which workerd alone does not: Brotli, since page weight is most
 *  of a phone's load, and HTTP/2, since over HTTP/1.1 a browser fetches six files at a time and a page's fifty small
 *  bundles queue for seconds. Browsers speak HTTP/2 only over TLS, so theirs is the https port. */
function edge(origin: URL, http: string) {
  const done = new Map<string, Buffer>();
  const answer = (req: IncomingMessage | Http2ServerRequest, res: ServerResponse | Http2ServerResponse) => {
    // The Worker sees one plain-http site on both ports: its origin checks and cookie names depend on it.
    const kept = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !k.startsWith(":")));
    const headers = { ...kept, host: new URL(http).host, ...(kept.origin && { origin: http }) };
    const write = (status: number, h: OutgoingHttpHeaders, body?: Buffer) => {
      // Neither belongs in HTTP/2, which has no connections to keep.
      const { connection: _, "transfer-encoding": __, "keep-alive": ___, ...rest } = h;
      (res as ServerResponse).writeHead(status, rest);
      if (body) (res as ServerResponse).end(body);
    };
    const up = request({ host: origin.hostname, port: origin.port, path: req.url, method: req.method, headers }, (from) => {
      const { "content-length": length, ...h } = from.headers;
      const wants = /\bbr\b/.test(String(req.headers["accept-encoding"])) && /text|json|javascript|xml|svg/.test(from.headers["content-type"] ?? "");
      if (!wants || req.method === "HEAD") return void (write(from.statusCode!, { ...h, ...(length && { "content-length": length }) }), from.pipe(res as ServerResponse));
      const chunks: Buffer[] = [];
      from.on("data", (c: Buffer) => chunks.push(c)).on("end", () => {
        const key = from.headers.etag && `${req.url} ${from.headers.etag}`;
        const send = (body: Buffer) => (key && done.set(key, body), write(from.statusCode!, { ...h, "content-encoding": "br", vary: "accept-encoding" }, body));
        const hit = key && done.get(key);
        if (hit) return send(hit);
        brotliCompress(Buffer.concat(chunks), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }, (e, body) => (e ? res.destroy(e) : send(body)));
      });
    });
    up.on("error", () => res.destroy());
    req.pipe(up);
  };
  return { plain: createServer(answer), secure: createSecureServer({ ...certificate(), allowHTTP1: true }, answer) };
}

/** A throwaway certificate; the bench tells its own Chrome to accept it. */
function certificate() {
  const dir = mkdtempSync(join(tmpdir(), "tastebase-cert-")), key = join(dir, "key.pem"), cert = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "7", "-subj", "/CN=127.0.0.1", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const pem = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(dir, { recursive: true });
  return pem;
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
      const base = `http://127.0.0.1:${port}`, { plain, secure } = edge(url, base);
      const listen = (server: Server, at: number) => Effect.callback<void, Error>((ok) => void server.once("error", (e) => ok(Effect.fail(e))).listen(at, "127.0.0.1", () => ok(Effect.void)));
      yield* listen(plain, port);
      yield* listen(secure, port + 1);
      yield* Effect.addFinalizer(() => Effect.sync(() => (plain.close(), secure.close())));
      mkdirSync(join(root, "bench-results"), { recursive: true });
      writeFileSync(LOCAL, JSON.stringify({ base, secure: `https://127.0.0.1:${port + 1}`, cookie: account.cookie, key: account.key } satisfies Target));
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
