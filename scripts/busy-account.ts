// The account a local copy is seeded with: near the most a person would keep, so signed-in pages and keyed calls are
// measured at their worst. Rows are written as the app writes them (site/src/lib/auth-data.ts).
import { createHmac, createHash } from "node:crypto";
import { aesthetics, libraries } from "../src/registry/index.ts";
import { STATS_KEY, VIEWS_KEY, type Stats } from "../src/trending.ts";

export async function busyAccount(secret: string) {
  const now = Date.now(), iso = new Date(now).toISOString(), later = new Date(now + 7 * 864e5).toISOString();
  const user = "local-user", token = "local-session-token-0123456789abcdef", key = `tb_sk_${"local".padEnd(24, "x")}`;
  const ids = libraries.map((l) => l.id), looks = aesthetics.map((a) => a.id);
  // Hearts from one end of the registry, hides from the other: what agents are asked for most stays offered.
  const hearts = ids.slice(0, 90), hidden = ids.slice(-25);
  const sql: (string | number | null)[][] = [
    [`insert into user (id, name, email, emailVerified, image, createdAt, updatedAt) values (?, ?, ?, 1, null, ?, ?)`, user, "Local Tester", "local@example.test", iso, iso],
    [`insert into session (id, expiresAt, token, createdAt, updatedAt, userId) values (?, ?, ?, ?, ?, ?)`, "local-session", later, token, iso, iso, user],
    ...hearts.map((id, i) => [`insert into saved (userId, lib, createdAt) values (?, ?, ?)`, user, id, now + i]),
    ...hidden.map((id, i) => [`insert into hidden (userId, item, createdAt) values (?, ?, ?)`, user, id, now + i]),
    ...looks.slice(0, 15).map((look, i) => [`insert into off_look (userId, item, look, createdAt) values (?, ?, ?, ?)`, user, ids[100 + i]!, look, now + i]),
    ...Array.from({ length: 20 }, (_, i) => i).flatMap((i) => [
      [`insert into folder (id, userId, name, public, createdAt) values (?, ?, ?, ?, ?)`, `folder${i}`, user, `Project ${i + 1}`, i % 4 ? 0 : 1, now + i],
      ...ids.slice(i * 4, i * 4 + 12).map((id, j) => [`insert into folder_lib (folderId, lib, createdAt) values (?, ?, ?)`, `folder${i}`, id, now + j]),
    ]),
    [`insert into pref (userId, look, framework, updatedAt) values (?, ?, ?, ?)`, user, "minimal", "react", now],
    [`insert into agent_key (id, userId, name, hash, last4, createdAt) values (?, ?, ?, ?, ?, ?)`, "localkey", user, "Local agent", createHash("sha256").update(key).digest("hex"), key.slice(-4), now],
  ];
  const stats: Stats = Object.fromEntries(libraries.filter((l) => !l.partOf).map((l, i) => [l.id, { stars: 500 + i * 211, starsWeek: (i * 37) % 260, downloadsWeek: 1000 + i * 977, agentUses: (i * 13) % 90, updatedAt: iso.slice(0, 10) }]));
  // better-auth signs its cookie: the token, a dot, and its HMAC-SHA256 in base64.
  const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", secret).update(token).digest("base64")}`)}`;
  return { sql, kv: { [STATS_KEY]: JSON.stringify(stats), [VIEWS_KEY]: JSON.stringify({ views: 1200, visitors: 300 }) }, cookie, key };
}
