import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Stack } from "alchemy/Stack";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import path from "node:path";
import { refuseProdDestroy } from "./scripts/stage.ts";

refuseProdDestroy(process.argv);

// Prod's domain, attached to the prod Worker by hand (docs/operations/deploy.md#custom-domain). No `domain` prop: Alchemy then
// leaves the attachment alone, and CI's token needs no zone access. Prod keeps answering on workers.dev too.
const DOMAIN = "tastebase.design";

export const Stats = Cloudflare.KV.Namespace("Stats");
export const Db = Cloudflare.D1.Database("Db", { migrations: path.join(import.meta.dirname, "migrations") });

// Forms (/submit, /feedback, /sponsor) email the admin. Cloudflare's free plan only sends from a domain with Email Routing
// to a verified address, so both come from .env (CI: repo variables): FORMS_FROM, e.g. tastebase@<a routing zone>, and
// FORMS_TO, the admin inbox. Without them the forms answer "not set up" and nothing else changes.
const formsFrom = process.env.FORMS_FROM, formsTo = process.env.FORMS_TO;
const forms = !!(formsFrom && formsTo);
export const FormsInbox = Cloudflare.Email.Address("FormsInbox", { email: formsTo ?? "" });
export const FormsMail = Cloudflare.Email.SendEmail("FormsMail", { destinationAddress: formsTo, allowedSenderAddresses: formsFrom ? [formsFrom] : [] });
// Turnstile on the forms. Subdomains are covered, so one widget serves prod and every pr-<n> preview of a stage.
export const FormsCaptcha = Cloudflare.Turnstile.Widget("FormsCaptcha", {
  domains: ["ehsanulsiam.workers.dev", DOMAIN],
  mode: "managed",
});
// Cloudflare's always-pass test keys, for laptops (a real widget would need localhost on its domain list).
const TEST_CAPTCHA = { TURNSTILE_SITEKEY: "1x00000000000000000000AA", TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" };

export const Website = Cloudflare.Website.Astro(
  "Website",
  Stack.useSync(({ stage }) => {
    const usageDataset = stage === "prod" ? "tastebase_usage" : "tastebase_usage_dev";
    const viewsDataset = stage === "prod" ? "tastebase_views" : "tastebase_views_dev";
    return {
    name: stage === "prod" ? "tastebase" : `tastebase-${stage.replace(/[^a-z0-9-]/g, "-")}`,
    // Absolute paths: `alchemy dev` resolves a relative rootDir/main against the wrong base.
    rootDir: path.join(import.meta.dirname, "site"),
    main: path.join(import.meta.dirname, "site/src/worker.ts"), // Astro's handler + scheduled()
    // hourly; each run refreshes the 24 stalest libraries (free-plan subrequest limit). Prod only: the free plan allows 5
    // cron triggers per account, and a pr-<n> preview with its own filled that up and failed to deploy.
    crons: stage === "prod" ? ["17 * * * *"] : [],
    sessionKVBindingName: false,
    observability: { enabled: true },
    env: {
      STATS: Stats,
      // Fine-grained GitHub token, public repositories read-only. Unauthenticated calls from
      // Cloudflare's shared egress IPs hit GitHub's 60/hour limit.
      STATS_GITHUB_TOKEN: Config.Redacted("STATS_GITHUB_TOKEN"),
      USAGE: Cloudflare.AnalyticsEngine.Dataset("Usage", { dataset: usageDataset }),
      AI: Cloudflare.Workers.AI(),
      USAGE_DATASET: usageDataset,
      VIEWS: Cloudflare.AnalyticsEngine.Dataset("Views", { dataset: viewsDataset }),
      VIEWS_DATASET: viewsDataset,
      ...(process.env.USAGE_API_TOKEN && { USAGE_API_TOKEN: Config.Redacted("USAGE_API_TOKEN") }),
      ...(process.env.CLOUDFLARE_ACCOUNT_ID && { CF_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID }),
      ...(stage.startsWith("dev") ? TEST_CAPTCHA : { TURNSTILE_SITEKEY: Effect.map(FormsCaptcha, (w) => w.sitekey), TURNSTILE_SECRET: Effect.map(FormsCaptcha, (w) => w.secret) }),
      // Under `alchemy dev` the mail binding writes .eml files to .alchemy/local/email instead of sending.
      MAIL: FormsMail,
      FORMS_FROM: formsFrom ?? "",
      FORMS_TO: formsTo ?? "",
      DB: Db,
      ...authEnv(stage),
      ...(process.env.ADMIN_EMAILS && { ADMIN_EMAILS: process.env.ADMIN_EMAILS }),
    },
  };
  }),
);

function authEnv(stage: string) {
  const { CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_JWT_KEY, CLERK_PROVIDERS } = process.env;
  if (!CLERK_PUBLISHABLE_KEY || !CLERK_SECRET_KEY || !CLERK_JWT_KEY) {
    // Without keys the site runs signed out, which on production would lock everyone out of their account.
    if (stage === "prod" && process.argv.includes("deploy")) throw new Error("Production needs CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY and CLERK_JWT_KEY. See docs/operations/deploy.md.");
    return undefined;
  }
  return { CLERK_PUBLISHABLE_KEY, CLERK_JWT_KEY, CLERK_SECRET_KEY: Config.Redacted("CLERK_SECRET_KEY"), ...(CLERK_PROVIDERS && { CLERK_PROVIDERS }) };
}

export type WebsiteEnv = Cloudflare.InferEnv<typeof Website>;

export default Alchemy.Stack(
  "tastebase",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const site = yield* Website;
    const stats = yield* Stats;
    const db = yield* Db;
    // Registering the inbox makes Cloudflare email it a verification link once; the binding can send only after that.
    if (forms && (yield* Alchemy.Stage) === "prod") yield* FormsInbox;
    return { url: site.url, workerName: site.workerName, statsNamespaceId: stats.namespaceId, databaseId: db.databaseId };
  }),
);
