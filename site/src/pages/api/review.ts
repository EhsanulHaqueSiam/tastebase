import { env } from "cloudflare:workers";
import { MAX_REASON, setReview } from "../../lib/auth-data.ts";
import { hideId, json, libId, signedIn } from "../../lib/auth.ts";
import { aesthetics } from "../../lib/server.ts";

// POST /api/review {item, verdict, look?, reason?}: what the user decided about one item, for their agent to follow. A null
// verdict forgets it. "use" and "depends" are for whole libraries; "never" also takes a resource or a kit part, and may
// hold under one look only.
export const POST = signedIn(async (user, b) => {
  const verdict = b?.verdict === null || b?.verdict === "use" || b?.verdict === "depends" || b?.verdict === "never" ? b.verdict : undefined;
  const item = verdict === "use" || verdict === "depends" ? libId(b?.item) : hideId(b?.item);
  const look = b?.look ? aesthetics.find((a) => a.id === b.look)?.id : "";
  if (verdict === undefined || !item || look === undefined || (look && verdict !== "never" && verdict !== null)) return json({ error: "Send {item, verdict, look?, reason?}." }, 400);
  const reason = typeof b?.reason === "string" ? b.reason.trim().replace(/\s+/g, " ").slice(0, MAX_REASON) : "";
  await setReview(env.DB, user.id, { item, look, verdict, reason });
  return json({ ok: true });
});
