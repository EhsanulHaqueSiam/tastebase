/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { approveLogin, claimLogin, createRequest, MAX_KEYS, MAX_OPEN_REQUESTS, MAX_REQUESTS_A_DAY, myRequests, openRequests, settleRequests, siteUrl, createFolder, deleteAgentKey, deleteKey, keyOwner, deleteFolder, isAdmin, listPicks, loadAccount, makeAgentKey, mergeSaved, offLookCounts, listActivity, logActivity, MAX_ACTIVITY_A_DAY, dropOldActivity, readFolder, saveTaste, setLog, setPick, setPrefs, setReview, setSaved, tasteForKey, tasteForUser, updateFolder } from "./auth-data.ts";
import { memoryD1 } from "./d1-shim.test-util.ts";

function setup() {
  const d1 = memoryD1();
  for (const m of ["0001_accounts", "0002_taste", "0003_editor_picks", "0004_off_look", "0005_pref", "0006_agent_keys", "0007_site_request", "0008_reviews"]) d1.exec(readFileSync(new URL(`../../../migrations/${m}.sql`, import.meta.url), "utf8"));
  for (const u of ["ana", "bo"]) d1.exec(`insert into user values ('${u}', '${u}', '${u}@x.dev', 1, null, 0, 0)`);
  return d1 as unknown as D1Database;
}

test("first sign-in merges the browser's hearts into the account without duplicates, in browser order", async () => {
  const db = setup();
  await setSaved(db, "ana", "vaul", true);
  await mergeSaved(db, "ana", ["sonner", "vaul", "motion"]);
  assert.deepEqual((await loadAccount(db, "ana")).saved, ["vaul", "sonner", "motion"]);
  await setSaved(db, "ana", "vaul", false);
  assert.deepEqual((await loadAccount(db, "ana")).saved, ["sonner", "motion"]);
  assert.deepEqual((await loadAccount(db, "bo")).saved, []);
});

test("a private folder is readable and editable only by its owner; a public one is readable by anyone", async () => {
  const db = setup();
  const f = (await createFolder(db, "ana", "Sheets", "vaul"))!;
  assert.equal(await readFolder(db, f.id, "bo"), null);
  assert.equal(await readFolder(db, f.id, undefined), null);
  assert.equal((await readFolder(db, f.id, "ana"))?.mine, true);

  assert.equal(await updateFolder(db, "bo", f.id, { public: true, add: "sonner", name: "mine now" }), false);
  assert.equal(await deleteFolder(db, "bo", f.id), false);
  assert.equal(await readFolder(db, f.id, "bo"), null);

  assert.equal(await updateFolder(db, "ana", f.id, { public: true, add: "sonner" }), true);
  const shared = await readFolder(db, f.id, "bo");
  assert.deepEqual(shared && { name: shared.name, libs: shared.libs, mine: shared.mine, owner: shared.owner.name }, { name: "Sheets", libs: ["vaul", "sonner"], mine: false, owner: "ana" });

  assert.equal(await deleteFolder(db, "ana", f.id), true);
  assert.equal(await readFolder(db, f.id, "ana"), null);
  assert.deepEqual((await loadAccount(db, "ana")).folders, []);
});

test("an agent key reads its owner's hidden and hearted items; each key signs out on its own", async () => {
  const db = setup();
  await setSaved(db, "ana", "sonner", true);
  await setReview(db, "ana", { item: "vaul", verdict: "never" });
  await setReview(db, "bo", { item: "motion", verdict: "never" });
  const laptop = (await makeAgentKey(db, "ana", "laptop"))!;
  const taste = await tasteForKey(db, laptop.key);
  assert.deepEqual(taste && { hide: [...taste.hide], like: [...taste.like] }, { hide: ["vaul"], like: ["sonner"] });

  const desk = (await makeAgentKey(db, "ana", "desk"))!;
  assert.deepEqual((await loadAccount(db, "ana")).keys.map((k) => [k.name, k.last4]), [["laptop", laptop.key.slice(-4)], ["desk", desk.key.slice(-4)]]);
  await deleteAgentKey(db, "bo", laptop.entry.id); // not bo's key: nothing happens
  await deleteAgentKey(db, "ana", laptop.entry.id);
  assert.equal(await tasteForKey(db, laptop.key), undefined);
  await setReview(db, "ana", { item: "vaul", verdict: null });
  assert.deepEqual([...(await tasteForKey(db, desk.key))!.hide], []);
  await deleteKey(db, desk.key);
  assert.deepEqual((await loadAccount(db, "ana")).keys, []);
  assert.equal(await tasteForKey(db, "tb_sk_made_up"), undefined);
});

test("a terminal claims one key after its login is approved, once, and only within 10 minutes", async () => {
  const db = setup();
  const id = "a".repeat(64);
  assert.equal(await claimLogin(db, id), undefined); // waiting
  assert.equal(await approveLogin(db, "ana", id, "omarchy"), "ok");
  assert.equal(await approveLogin(db, "bo", id, "theirs"), "approved"); // a login belongs to the first approval
  const made = await claimLogin(db, id);
  assert.ok(made && made !== "refused");
  assert.equal((await keyOwner(db, made.key))?.name, "ana");
  assert.equal((await loadAccount(db, "ana")).keys[0]?.name, "omarchy");
  assert.equal(await claimLogin(db, id), "refused"); // a second claim makes nothing
  assert.equal(await approveLogin(db, "ana", id, "again"), "approved"); // nor does approving the used link again
  assert.equal((await loadAccount(db, "ana")).keys.length, 1);

  const full = "b".repeat(64);
  for (let i = 0; i < MAX_KEYS - 1; i++) await makeAgentKey(db, "bo", `k${i}`);
  assert.equal(await approveLogin(db, "bo", full, "the last one"), "ok");
  await makeAgentKey(db, "bo", "made meanwhile"); // the account fills up between approval and claim
  assert.equal(await claimLogin(db, full), "refused");
  assert.equal(await approveLogin(db, "bo", "e".repeat(64), "one too many"), "full"); // refused up front, not after

  // An approval that expired and was approved again by someone else makes a key for the one approving now.
  const reused = "d".repeat(64);
  await approveLogin(db, "ana", reused, "ana's");
  (db as unknown as { exec: (s: string) => void }).exec(`update device_login set createdAt = 0 where id = '${reused}'`);
  (db as unknown as { exec: (s: string) => void }).exec(`delete from agent_key where userId = 'bo'`);
  assert.equal(await approveLogin(db, "bo", reused, "bo's"), "ok"); // the stale approval was cleared
  const now = await claimLogin(db, reused);
  assert.ok(now && now !== "refused");
  assert.deepEqual([(await keyOwner(db, now.key))?.name, now.entry.name], ["bo", "bo's"]);

  const old = "c".repeat(64);
  await approveLogin(db, "ana", old, "old");
  (db as unknown as { exec: (s: string) => void }).exec(`update device_login set createdAt = 0 where id = '${old}'`);
  assert.equal(await claimLogin(db, old), undefined);
});

test("the taste tool's saves reach the key's owner: off-look per look, counted across users; undo clears every mark", async () => {
  const db = setup();
  const { key } = (await makeAgentKey(db, "ana", "Key"))!;
  await saveTaste(db, "ana", "kokonut-ui/pull-cord", "hide");
  await saveTaste(db, "ana", "sonner", "off-look", "minimal");
  await saveTaste(db, "ana", "sonner", "off-look", "apple");
  await saveTaste(db, "bo", "sonner", "off-look", "minimal");
  await saveTaste(db, "ana", "vaul", "like");
  const t = (await tasteForKey(db, key))!;
  assert.deepEqual({ userId: t.userId, hide: [...t.hide], like: [...t.like], minimal: [...t.offLook.get("minimal")!] }, { userId: "ana", hide: ["kokonut-ui/pull-cord"], like: ["vaul"], minimal: ["sonner"] });
  assert.deepEqual((await offLookCounts(db)).map((r) => ({ ...r })), [{ item: "sonner", look: "minimal", users: 2 }, { item: "sonner", look: "apple", users: 1 }]);
  for (const id of ["sonner", "kokonut-ui/pull-cord", "vaul"]) await saveTaste(db, "ana", id, "undo");
  const after = (await tasteForKey(db, key))!;
  assert.deepEqual([after.hide.size, after.offLook.size, after.like.size], [0, 0, 0]);
});

test("editor's picks list newest first; re-wording keeps a pick's place, unpicking drops it", async () => {
  const db = setup();
  await setPick(db, "vaul", "The drawer that feels native.");
  await setPick(db, "sonner", "Toasts with promise states.");
  await setPick(db, "vaul", "The only drawer that feels native on a phone.");
  assert.deepEqual((await listPicks(db)).map((p) => ({ ...p })), [
    { id: "sonner", reason: "Toasts with promise states." },
    { id: "vaul", reason: "The only drawer that feels native on a phone." },
  ]);
  await setPick(db, "sonner", null);
  assert.deepEqual((await listPicks(db)).map((p) => p.id), ["vaul"]);
});

test("only a verified email on ADMIN_EMAILS may pick; an unset list means nobody", () => {
  const ana = { email: "Ana@x.dev", emailVerified: true };
  assert.equal(isAdmin(ana, " bo@x.dev, ana@x.dev"), true);
  assert.equal(isAdmin(ana, "bo@x.dev"), false);
  assert.equal(isAdmin(ana, undefined), false);
  assert.equal(isAdmin(ana, ""), false);
  assert.equal(isAdmin({ ...ana, emailVerified: false }, "ana@x.dev"), false);
});

test("saved defaults and single off-look marks reach the agent key and the account, and only that user's", async () => {
  const db = setup();
  const { key, entry } = (await makeAgentKey(db, "ana", "Key"))!;
  assert.deepEqual(await tasteForUser(db, "ana").then((t) => t && [t.look, t.framework]), [undefined, undefined]);
  await setPrefs(db, "ana", { look: "glass", framework: "vue" });
  await setPrefs(db, "ana", { look: "neo-brutalism", framework: null });
  await setReview(db, "ana", { item: "sonner", look: "minimal", verdict: "never" });
  await setReview(db, "ana", { item: "sonner", look: "glass", verdict: "never" });
  await setReview(db, "ana", { item: "sonner", look: "glass", verdict: null });
  const t = (await tasteForKey(db, key))!;
  assert.deepEqual([t.look, t.framework, [...t.offLook.keys()], [...t.offLook.get("minimal")!]], ["neo-brutalism", undefined, ["minimal"], ["sonner"]]);
  const a = await loadAccount(db, "ana");
  assert.deepEqual([a.look, a.framework, a.reviews.map((r) => [r.item, r.look, r.verdict])], ["neo-brutalism", null, [["sonner", "minimal", "never"]]]);
  assert.equal((await tasteForUser(db, "bo"))!.look, undefined);
  await deleteAgentKey(db, "ana", entry.id);
  assert.equal(await tasteForKey(db, key), undefined);
  assert.deepEqual((await loadAccount(db, "ana")).keys, []);
});

test("a site request is https only and normalized, once per user per link, within the open and daily caps", async () => {
  assert.deepEqual(siteUrl(" https://WWW.MagicUI.design/docs/#top "), { url: "https://magicui.design/docs", host: "magicui.design" });
  for (const bad of ["http://x.dev", "javascript:alert(1)", "https://localhost", "https://www.com", "https://www.", "https://x.dev.", "not a url", 7]) assert.equal(siteUrl(bad), undefined);
  // Normalizing a stored link again gives it back unchanged: an admin settles by it. www. and the bare host are one site.
  for (const v of ["https://example.com/docs//", "https://www.x.dev/", "https://www.www.x.dev", "https://x.dev", "https://x.dev/p?item=docs/"]) assert.equal(siteUrl(siteUrl(v)!.url)!.url, siteUrl(v)!.url);
  assert.equal(siteUrl("https://www.x.dev")!.url, siteUrl("https://x.dev")!.url);
  assert.equal(siteUrl(`https://x.dev/${"é".repeat(200)}`), undefined); // over 500 once encoded
  assert.equal(siteUrl("https://x.dev/p?item=docs/")!.url, "https://x.dev/p?item=docs/"); // the query is left alone

  const db = setup();
  const at = (u: string) => siteUrl(u)!;
  assert.ok("ok" in (await createRequest(db, "ana", at("https://uiverse.io"), "buttons")));
  const again = await createRequest(db, "ana", at("https://uiverse.io/"), "");
  assert.equal("duplicate" in again && again.duplicate?.status, "open"); // the same link, said differently
  assert.ok("ok" in (await createRequest(db, "bo", at("https://uiverse.io"), ""))); // someone else may ask too

  for (let i = 1; i < MAX_REQUESTS_A_DAY; i++) assert.ok("ok" in (await createRequest(db, "ana", at(`https://site${i}.dev`), "")));
  assert.ok("limit" in (await createRequest(db, "ana", at("https://one-too-many.dev"), ""))); // 5 a day
  (db as unknown as { exec: (s: string) => void }).exec(`update site_request set createdAt = 0`);
  for (let i = MAX_REQUESTS_A_DAY; i < MAX_OPEN_REQUESTS; i++) assert.ok("ok" in (await createRequest(db, "ana", at(`https://site${i}.dev`), "")));
  (db as unknown as { exec: (s: string) => void }).exec(`update site_request set createdAt = 0`);
  assert.ok("limit" in (await createRequest(db, "ana", at("https://eleventh.dev"), ""))); // 10 waiting

  // Settling a link settles every user's request for it; the queue shows names, never emails.
  assert.deepEqual((await openRequests(db)).filter((r) => r.host === "uiverse.io").map((r) => r.by), ["ana", "bo"]);
  assert.equal(await settleRequests(db, "https://uiverse.io", { status: "added", libId: "uiverse" }), 2);
  const [mine] = (await myRequests(db, "bo")).filter((r) => r.host === "uiverse.io");
  assert.deepEqual([mine?.status, mine?.libId], ["added", "uiverse"]);
  assert.equal(await settleRequests(db, "https://uiverse.io", { status: "declined", reason: "late" }), 0); // already settled
  assert.ok("ok" in (await createRequest(db, "ana", at("https://eleventh.dev"), ""))); // an added one frees a slot
});

test("a review reaches the agent with its reason; one everywhere replaces marks for single looks, and a mark leaves a use standing", async () => {
  const db = setup();
  const { key } = (await makeAgentKey(db, "ana", "Laptop"))!;
  const taste = async () => (await tasteForKey(db, key))!;
  await setReview(db, "ana", { item: "sonner", verdict: "use", reason: 'stacks, "swipes", and undoes' });
  await setReview(db, "ana", { item: "visx", verdict: "depends", reason: "only for custom charts" });
  await setReview(db, "ana", { item: "sonner", look: "neo-brutalism", verdict: "never" });
  assert.deepEqual([...(await taste()).verdicts], [["visx", { verdict: "depends", reason: "only for custom charts" }], ["sonner", { verdict: "use", reason: 'stacks, "swipes", and undoes' }]]);
  assert.deepEqual([...(await taste()).offLook.get("neo-brutalism")!], ["sonner"]);
  await setReview(db, "ana", { item: "sonner", verdict: "never" });
  assert.deepEqual([[...(await taste()).hide], (await taste()).offLook.size, (await taste()).verdicts.has("sonner")], [["sonner"], 0, false]);
  // An agent's mark for one look never brings back what is ruled out everywhere, and carries the agent's name.
  await saveTaste(db, "ana", "sonner", "off-look", "minimal", "Laptop");
  assert.deepEqual([...(await taste()).hide], ["sonner"]);
  await saveTaste(db, "ana", "visx", "use", undefined, "Laptop", "Custom charts");
  await saveTaste(db, "ana", "sonner", "depends", undefined, "Laptop", "Undo actions");
  await saveTaste(db, "ana", "sonner", "off-look", "minimal", "Laptop", "Too loud");
  await saveTaste(db, "ana", "vaul", "hide", undefined, "Laptop", "Focus bug");
  assert.deepEqual([...(await taste()).verdicts], [["sonner", { verdict: "depends", reason: "Undo actions" }], ["visx", { verdict: "use", reason: "Custom charts" }]]);
  assert.deepEqual([...(await taste()).offLook.get("minimal")!], ["sonner"]);
  assert.deepEqual((await loadAccount(db, "ana")).reviews.map(r => [r.item, r.look, r.verdict, r.reason, r.by]), [
    ["vaul", "", "never", "Focus bug", "Laptop"],
    ["sonner", "minimal", "never", "Too loud", "Laptop"],
    ["sonner", "", "depends", "Undo actions", "Laptop"],
    ["visx", "", "use", "Custom charts", "Laptop"],
  ]);
  await saveTaste(db, "ana", "sonner", "undo");
  assert.ok(!(await taste()).verdicts.has("sonner"));
  assert.equal((await taste()).offLook.size, 0);
  assert.deepEqual((await loadAccount(db, "bo")).reviews, []);
});

test("what was hidden or marked before reviews existed carries over", () => {
  const d1 = memoryD1();
  const run = (m: string) => d1.exec(readFileSync(new URL(`../../../migrations/${m}.sql`, import.meta.url), "utf8"));
  for (const m of ["0001_accounts", "0002_taste", "0003_editor_picks", "0004_off_look", "0005_pref", "0006_agent_keys", "0007_site_request"]) run(m);
  d1.exec(`insert into user values ('ana', 'ana', 'ana@x.dev', 1, null, 0, 0); insert into hidden values ('ana', 'vaul', 5); insert into off_look values ('ana', 'sonner', 'minimal', 6)`);
  run("0008_reviews");
  return loadAccount(d1 as unknown as D1Database, "ana").then((a) => assert.deepEqual(a.reviews.map((r) => [r.item, r.look, r.verdict, r.createdAt]), [["sonner", "minimal", "never", 6], ["vaul", "", "never", 5]]));
});

test("an agent's answers are kept only while its owner asks, for them alone, up to a day's cap and for 30 days", async () => {
  const db = setup();
  const ask = (who: string, n = 1) => Promise.all(Array.from({ length: n }, (_, i) => logActivity(db, who, "Laptop", { tool: "pick", ask: `toast ${i}`, look: "minimal", picks: ["sonner", "ding"] })));
  await ask("ana");
  assert.deepEqual(await listActivity(db, "ana"), []); // off until asked for
  await setPrefs(db, "ana", { look: "minimal", framework: null });
  await setLog(db, "ana", true);
  assert.deepEqual([(await loadAccount(db, "ana")).log, (await loadAccount(db, "ana")).look], [true, "minimal"]);
  await ask("ana");
  const [kept] = await listActivity(db, "ana");
  assert.deepEqual([kept!.agent, kept!.tool, kept!.ask, kept!.look, kept!.picks], ["Laptop", "pick", "toast 0", "minimal", ["sonner", "ding"]]);
  assert.deepEqual(await listActivity(db, "bo"), []);
  await ask("ana", MAX_ACTIVITY_A_DAY + 5);
  const count = () => db.prepare("select count(*) as n from activity").first<{ n: number }>().then((r) => r!.n);
  assert.equal(await count(), MAX_ACTIVITY_A_DAY);
  await db.prepare("update activity set createdAt = createdAt - ? where id = ?").bind(31 * 86_400_000, kept!.id).run();
  assert.ok(!(await listActivity(db, "ana")).some((x) => x.id === kept!.id));
  await dropOldActivity(db);
  assert.equal(await count(), MAX_ACTIVITY_A_DAY - 1);
  await setPrefs(db, "ana", { look: null, framework: null }); // choosing a look never turns it off
  assert.equal((await loadAccount(db, "ana")).log, true);
  await setLog(db, "ana", false);
  assert.equal(await count(), 0);
});
