/// <reference types="node" />
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { linkUser, type Identity, userOfClerk } from "./clerk-user.ts";
import { memoryD1 } from "./d1-shim.test-util.ts";

const dir = new URL("../../../migrations/", import.meta.url);
function setup() {
  const d1 = memoryD1();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) d1.exec(readFileSync(new URL(f, dir), "utf8"));
  const user = (id: string, email: string, verified: number) => d1.exec(`insert into user (id, name, email, emailVerified, image, createdAt, updatedAt) values ('${id}', '${id}', '${email}', ${verified}, null, 0, 0)`);
  user("ana", "ana@x.dev", 1), user("bo", "bo@x.dev", 0), user("cy", "tw_1@placeholder", 0);
  d1.exec(`insert into account (id, accountId, providerId, userId, createdAt, updatedAt) values ('a1', '1001', 'github', 'ana', 0, 0), ('a2', '77', 'twitter', 'cy', 0, 0)`);
  d1.exec(`insert into saved values ('ana', 'vaul', 1)`);
  return { d1, db: d1 as unknown as D1Database };
}
const who = (clerkId: string, p: Partial<Identity> = {}): Identity => ({ clerkId, name: "New Name", image: null, emails: [], accounts: [], ...p });

test("a returning user gets their old row back by provider account, even under a new address", async () => {
  const { db } = setup();
  assert.equal((await linkUser(db, who("c1", { emails: ["changed@x.dev"], accounts: [{ provider: "github", id: "1001" }] }))).id, "ana");
  assert.equal((await linkUser(db, who("c2", { accounts: [{ provider: "twitter", id: "77" }] }))).id, "cy");
  assert.equal((await linkUser(db, who("c1"))).id, "ana");
  assert.deepEqual((await db.prepare(`select lib from saved where userId = 'ana'`).all()).results.map((r) => r.lib), ["vaul"]);
});

test("an address links a row only when both sides verified it", async () => {
  const { db } = setup();
  assert.equal((await linkUser(db, who("c1", { emails: ["ANA@x.dev"] }))).id, "ana");
  const bo = await linkUser(db, who("c2", { emails: ["bo@x.dev"] }));
  assert.equal(bo.id, "c2");
  assert.equal(bo.emailVerified, false, "an address someone else's row holds is not taken as verified");
});

test("one row never belongs to two Clerk users, and the same number at another provider is someone else", async () => {
  const { db } = setup();
  await linkUser(db, who("c1", { accounts: [{ provider: "github", id: "1001" }] }));
  assert.equal((await linkUser(db, who("c2", { emails: ["ana@x.dev"], accounts: [{ provider: "github", id: "1001" }] }))).id, "c2");
  assert.equal((await linkUser(setup().db, who("c3", { accounts: [{ provider: "google", id: "1001" }] }))).id, "c3");
});

test("someone new gets one row, however many requests arrive at once", async () => {
  const { db } = setup();
  const p = { emails: ["dee@x.dev"], accounts: [{ provider: "github" as const, id: "5" }] };
  const all = await Promise.all([1, 2, 3].map(() => linkUser(db, who("c9", p))));
  assert.deepEqual(all.map((u) => [u.id, u.email, u.emailVerified]), Array.from({ length: 3 }, () => ["c9", "dee@x.dev", true]));
  assert.equal((await db.prepare(`select count(*) as n from user where clerkId = 'c9'`).first<{ n: number }>())?.n, 1);
  assert.equal(await userOfClerk(db, "nobody"), undefined);
});
