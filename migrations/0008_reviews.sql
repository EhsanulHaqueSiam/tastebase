-- What each user decided about a library, resource or kit part (`item`), for their agent to follow: "use" it, "depends"
-- (offered, with `reason` as its condition) or "never". `look` is '' everywhere, or the one look a "never" holds under.
-- `by`: the agent key's name when an agent saved it, '' when the user did. Replaces "hidden" and "off_look", whose rows
-- are copied here; both stay, unread, so the Worker before this one still runs on this database.
create table "review" ("userId" text not null references "user" ("id") on delete cascade, "item" text not null, "look" text not null default '', "verdict" text not null, "reason" text not null default '', "by" text not null default '', "createdAt" integer not null, primary key ("userId", "item", "look"));
insert into "review" ("userId", "item", "verdict", "createdAt") select "userId", "item", 'never', "createdAt" from "hidden";
insert or ignore into "review" ("userId", "item", "look", "verdict", "createdAt") select "userId", "item", "look", 'never', "createdAt" from "off_look";
create index "review_look" on "review" ("look", "item");

-- What a user's agents asked and were offered, only for users who turned it on (`pref.log`), read by nobody else and
-- deleted after 30 days. `picks`: library ids, comma-separated.
alter table "pref" add column "log" integer not null default 0;
create table "activity" ("id" text not null primary key, "userId" text not null references "user" ("id") on delete cascade, "agent" text not null, "tool" text not null, "ask" text not null, "look" text, "picks" text not null, "createdAt" integer not null);
create index "activity_user" on "activity" ("userId", "createdAt");
create index "activity_age" on "activity" ("createdAt");
