/** Who signed in, as Clerk reports them. `accounts` and `emails` hold only what Clerk verified. */
export type Identity = {
  clerkId: string;
  name: string;
  image: string | null;
  /** The primary address first. */
  emails: string[];
  accounts: { provider: "github" | "google" | "twitter"; id: string }[];
};
export type SiteUser = { id: string; name: string; email: string; emailVerified: boolean; image: string | null };

type Row = Omit<SiteUser, "emailVerified"> & { emailVerified: number };
const toUser = (r: Row): SiteUser => ({ ...r, emailVerified: !!r.emailVerified });

export async function userOfClerk(db: D1Database, clerkId: string): Promise<SiteUser | undefined> {
  const row = await db.prepare(`select id, name, email, emailVerified, image from user where clerkId = ?`).bind(clerkId).first<Row>();
  return row ? toUser(row) : undefined;
}

/** The row for someone Clerk signed in: theirs already, else the one they made before Clerk, else a new one. An old row is
 *  theirs when it holds the same GitHub, Google or X account, or failing that an address both sides verified. */
export async function linkUser(db: D1Database, who: Identity): Promise<SiteUser> {
  const mine = await userOfClerk(db, who.clerkId);
  if (mine) return mine;
  const claim = (where: string, ...args: string[]) =>
    db.prepare(`update user set clerkId = ? where clerkId is null and id = (select u.id from user u ${where} limit 1)`).bind(who.clerkId, ...args).run().then((r) => r.meta.changes > 0);
  // A second request racing this one may claim or insert first; the unique index refuses this one and the read below finds it.
  try {
    let found = false;
    for (const a of who.accounts) found ||= await claim(`join account a on a.userId = u.id where u.clerkId is null and a.providerId = ? and a.accountId = ?`, a.provider, a.id);
    for (const e of who.emails) found ||= await claim(`where u.clerkId is null and u.emailVerified = 1 and lower(u.email) = lower(?)`, e);
    if (!found) await insert(db, who);
  } catch (e) {
    if (!(await userOfClerk(db, who.clerkId))) throw e;
  }
  const linked = await userOfClerk(db, who.clerkId);
  if (!linked) throw new Error("No account row after linking a Clerk user");
  return linked;
}

async function insert(db: D1Database, { clerkId, name, image, emails: [email] }: Identity) {
  const now = new Date().toISOString();
  const taken = email && (await db.prepare(`select 1 from user where lower(email) = lower(?)`).bind(email).first());
  // The column is unique and required. A placeholder is never verified, so it can match nobody and edits nothing.
  const own = email && !taken ? email : undefined;
  await db.prepare(`insert into user (id, name, email, emailVerified, image, createdAt, updatedAt, clerkId) values (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(clerkId, name, own ?? `${clerkId}@placeholder.invalid`, own ? 1 : 0, image, now, now, clerkId).run();
}
