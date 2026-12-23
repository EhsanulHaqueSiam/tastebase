-- Sign-in moves to Clerk. A user row keeps its id, so everything that points at it stays; "clerkId" says which Clerk
-- user it belongs to. better-auth's "account" table stays: its provider ids find a returning user's row.
alter table "user" add column "clerkId" text;
create unique index "user_clerkId_idx" on "user" ("clerkId");
