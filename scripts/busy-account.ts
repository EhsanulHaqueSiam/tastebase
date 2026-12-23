import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { aesthetics, libraries } from "../src/registry/index.ts";
import { STATS_KEY, VIEWS_KEY, type Stats } from "../src/trending.ts";

/** A Clerk session nobody issued: signed with a key made here, whose public half the local Worker trusts. No network.
 *  `cat` is how Clerk marks a session token apart from its other JWTs. */
function clerkSession(user: string, origin: string) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url"), now = Math.floor(Date.now() / 1000) - 5;
  const body = `${b64({ alg: "RS256", typ: "JWT", kid: "local", cat: "cl_B7d4PD111AAA" })}.${b64({ azp: origin, iss: "https://clerk.local.test", sub: user, sid: "sess_local", iat: now, nbf: now, exp: now + 7 * 86400, sts: "active", v: 2 })}`;
  const token = `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
  return {
    cookie: `__session=${token}; __client_uat=${now}`,
    env: { CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from("clerk.local.test$").toString("base64")}`, CLERK_SECRET_KEY: "sk_live_local", CLERK_JWT_KEY: publicKey.export({ type: "spki", format: "pem" }).toString() },
  };
}

export async function busyAccount(origin: string) {
  const now = Date.now(), iso = new Date(now).toISOString();
  const user = "local-user", clerkId = "user_local", key = `tb_sk_${"local".padEnd(24, "x")}`;
  const ids = libraries.map((l) => l.id), looks = aesthetics.map((a) => a.id);
  const hearts = ids.slice(0, 90), hidden = ids.slice(-25).filter((id) => id !== "visx" && id !== "cmdk");
  const review = (item: string, look: string, verdict: string, reason: string, i: number) => [`insert into review (userId, item, look, verdict, reason, createdAt) values (?, ?, ?, ?, ?, ?)`, user, item, look, verdict, reason, now - i * 36e5];
  const sql: (string | number | null)[][] = [
    [`insert into user (id, name, email, emailVerified, image, createdAt, updatedAt, clerkId) values (?, ?, ?, 1, null, ?, ?, ?)`, user, "Local Tester", "local@example.test", iso, iso, clerkId],
    ...hearts.map((id, i) => [`insert into saved (userId, lib, createdAt) values (?, ?, ?)`, user, id, now + i]),
    ...hidden.map((id, i) => review(id, "", "never", ["Looks heavy next to our cards", "Too heavy", "Hard to theme", ""][i % 4]!, i)),
    ...looks.slice(0, 15).map((look, i) => review(ids[100 + i]!, look, "never", "", 40 + i)),
    ...["shadcn-ui", "sonner", "motion", "recharts"].map((id, i) => review(id, "", "use", i % 2 ? "" : "We know it well and it takes our tokens", 60 + i)),
    ...["visx", "cmdk"].map((id, i) => review(id, "", "depends", "Only when the page needs a custom design", 70 + i)),
    ...Array.from({ length: 60 }, (_, i) => [`insert into activity (id, userId, agent, tool, ask, look, picks, createdAt) values (?, ?, ?, ?, ?, ?, ?, ?)`, `act${i}`, user, ["Claude Code", "Cursor"][i % 2]!, i % 3 ? "pick" : "plan", ["Billing page with plans and an invoices table", "toast after the settings form saves", "bottom sheet for filters", "Dashboard with charts and a command menu"][i % 4]!, "minimal", ["shadcn-ui,tanstack-table,sonner,lucide", "sonner,react-hot-toast", "vaul", "shadcn-ui,recharts,cmdk,number-flow,motion,lucide"][i % 4]!, now - i * 5 * 36e5]),
    ...Array.from({ length: 20 }, (_, i) => i).flatMap((i) => [
      [`insert into folder (id, userId, name, public, createdAt) values (?, ?, ?, ?, ?)`, `folder${i}`, user, `Project ${i + 1}`, i % 4 ? 0 : 1, now + i],
      ...ids.slice(i * 4, i * 4 + 12).map((id, j) => [`insert into folder_lib (folderId, lib, createdAt) values (?, ?, ?)`, `folder${i}`, id, now + j]),
    ]),
    [`insert into pref (userId, look, framework, log, updatedAt) values (?, ?, ?, 1, ?)`, user, "minimal", "react", now],
    [`insert into agent_key (id, userId, name, hash, last4, createdAt) values (?, ?, ?, ?, ?, ?)`, "localkey", user, "Local agent", createHash("sha256").update(key).digest("hex"), key.slice(-4), now],
  ];
  const stats: Stats = Object.fromEntries(libraries.filter((l) => !l.partOf).map((l, i) => [l.id, { stars: 500 + i * 211, starsWeek: (i * 37) % 260, downloadsWeek: 1000 + i * 977, agentUses: (i * 13) % 90, updatedAt: iso.slice(0, 10) }]));
  const { cookie, env } = clerkSession(clerkId, origin);
  return { sql, kv: { [STATS_KEY]: JSON.stringify(stats), [VIEWS_KEY]: JSON.stringify({ views: 1200, visitors: 300 }) }, cookie, key, env };
}
