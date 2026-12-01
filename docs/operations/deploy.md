# Deploying

## Stages

| Stage | How | URL |
| --- | --- | --- |
| `prod` | push to `main` (CI), or `pnpm run deploy` | https://tastebase.design (also `tastebase.<account>.workers.dev`) |
| `pr-<n>` | label a same-repo PR `preview` | `tastebase-pr-<n>.<account>.workers.dev`, posted on the PR |
| `dev_<user>` | `pnpm dev` | localhost |

State for every stage lives in Alchemy's Cloudflare state store, so CI and laptops see the same deployments.

## From a laptop

```bash
pnpm plan          # what would change in prod
pnpm run deploy    # apply (pnpm's own `deploy` command shadows the script name)
pnpm logs          # tail Workers Logs
pnpm probe https://tastebase.design
```

## CI

- `ci.yml`: `pnpm check` on every PR and push.
- `deploy.yml`: push to `main` → `pnpm check`, deploy `prod`, `pnpm probe`, commit status, then publish the CLI
  to npm as `<major.minor from package.json>.<run number>` (when `NPM_PUBLISH_ENABLED` is `true`). Manual runs redeploy `main` (`force` redeploys
  unchanged resources too).
- `preview.yml`: PR labelled `preview`, same repository only (it runs PR code with credentials).
- `preview-cleanup.yml`: label removed or PR closed → destroy `pr-<n>`. Runs from `main` under
  `pull_request_target`, so no PR code runs next to secrets.

All four stay skipped until the repository variable `DEPLOY_ENABLED` is `true`.

## One-time CI setup

`stacks/github.ts` declares the GitHub side: a Cloudflare API token scoped to Workers, KV, D1, account settings,
tail and Secrets Store write (the state store keeps its auth token there, and binding it needs write); the `CLOUDFLARE_API_TOKEN`, `STATS_GITHUB_TOKEN`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` and `BETTER_AUTH_SECRET` secrets (copied from `.env`), and the Google and X sign-in keys when `.env` has them; the `CLOUDFLARE_ACCOUNT_ID` and
`DEPLOY_ENABLED` variables; the `preview` and `library` labels. Done for this repo on 2026-11-08; re-run to
rotate the token or change any of it:

```bash
GITHUB_ACCESS_TOKEN="$(gh auth token)" sh scripts/with-env.sh pnpm alchemy deploy --config stacks/github.ts --stage prod
```

Minting the Cloudflare token works with the normal OAuth profile when "Account API Token Provisioning" was
turned on at sign-in (`pnpm alchemy profile edit --reconfigure Cloudflare` to redo it). Otherwise use a profile
holding an API token with Account API Tokens write. Always use `--stage prod` so every machine updates the
same resources.

npm publishes through trusted publishing, so no npm token is stored. The publish job stays skipped until the
repository variable `NPM_PUBLISH_ENABLED` is `true`. Not set up yet: npm only adds a trusted publisher for an
account with 2FA on. Once 2FA is on, run
`npm trust github tastebase --repo EhsanulHaqueSiam/tastebase --file deploy.yml --allow-publish`, then
`gh variable set NPM_PUBLISH_ENABLED --body true`. Until then, publish by hand: bump the minor in
`package.json` (0.1.0 is out, so 0.2.0 next) and merge that, then `pnpm build && npm publish` from `main`. Bump
the minor, not the patch: CI's patch is its run number, which starts low, and a lower version would take `latest`.

## Sign-in providers

Sign-in uses better-auth (`site/src/lib/auth.ts`). Each provider is optional on its own pair of keys, and the sign-in
sheet shows only the providers a stage has keys for. Every provider calls back to `<origin>/api/auth/callback/<id>`,
where `<id>` is `github`, `google` or `twitter` (better-auth's name for X). Register these origins with each app:

| Stage | Origin |
| --- | --- |
| prod | `https://tastebase.design` |
| preview | `https://tastebase-pr-<n>.ehsanulsiam.workers.dev` |
| local | `http://localhost:1337`, and `http://127.0.0.1:<port>` when `pnpm dev` lands on another port |

A GitHub OAuth app has one callback URL, and GitHub accepts a `redirect_uri` only on that URL's host (subdomains
included). Its callback is `https://tastebase.design/api/auth/callback/github`, so GitHub sign-in works on prod's
domain; previews, laptops and prod's old `workers.dev` host need their own OAuth app to sign in with GitHub. Google and X match redirect
URIs exactly: register prod and `http://localhost:1337/api/auth/callback/<id>`, and add a preview's URI only while you
test sign-in on that preview. A preview without its URI still deploys; only that provider's sign-in fails there.

**Google.** In Google Cloud Console, create a project, then APIs & Services → OAuth consent screen: External, app name
tastebase, your support email, scopes `openid`, `email` and `profile` only (they need no review), and publish it.
Then Credentials → Create credentials → OAuth client ID → Web application. Authorized JavaScript origins: the origins
above. Authorized redirect URIs: `<origin>/api/auth/callback/google` for each. The client ID and secret go in `.env`
as `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

**X.** In the X developer portal (developer.x.com), create a project and an app, then User authentication settings →
Set up: OAuth 2.0, type Web App (a confidential client), permissions Read, and turn on "Request email from users"
(it needs the app's terms and privacy URLs: `<prod origin>/terms` works for both). Callback URIs:
`<origin>/api/auth/callback/twitter` for each origin above; website URL: the prod origin. Keys and tokens → OAuth 2.0
Client ID and Client Secret go in `.env` as `AUTH_X_ID` and `AUTH_X_SECRET`. Without email access X shares no email,
and better-auth stores a placeholder; sign-in still works.

Then copy the keys to CI by re-running the GitHub stack (above). Both workflows already pass them to the deploy; the
next deploy of each stage picks them up.

## Editor's picks

Accounts whose verified email is on `ADMIN_EMAILS` (comma-separated, matched case-insensitively) see "Make editor's
pick" on every library and resource page; everyone else, and every stage without the variable, sees no toggle and gets
403 from `POST /api/picks`. Picks live in D1, so a new one shows without a deploy (within two minutes: browsers cache
`/api/picks`). To set it:

1. Put `ADMIN_EMAILS=you@example.com` in `.env` (use the email your GitHub, Google or X account signs in with). `pnpm dev`
   reads it at once.
2. Re-run the GitHub stack (above) to store it as the `ADMIN_EMAILS` secret, then redeploy prod (merge anything, or
   run the Deploy workflow by hand).

## How users get updates

- **Hosted MCP**: every prod deploy.
- **CLI** (`npx -y tastebase@latest`): every prod deploy publishes a new version, once `NPM_PUBLISH_ENABLED` is on.
- **Skill**: the Claude Code plugin (`.claude-plugin/`, no `version`, so each commit is an update) and
  `npx skills add` both read `skills/tastebase` from `main`. Their copies only change when the user updates, so
  the MCP instructions carry `SKILL_VERSION`, a hash of the skill, and send agents whose copy differs to the
  Update section of `/llms.txt`. `src/skill.test.ts` fails until the hash is set after editing the skill.

- **The site in an open tab**: a deploy deletes the previous build's `/_astro` scripts. Every page carries its build
  id (`<meta name="tb-build">`, the `__BUILD__` define in `site/astro.config.ts`); a client navigation into a page of
  another build loads it whole (`site/src/lib/prefetch.ts`), and a script that fails to load reloads the page once per
  build (`Base.astro`).

Not declared because GitHub Free does not offer them on private repos: deployment environments with required
reviewers and branch protection. Add them to the stack when the repo is public or on a paid plan.

## Custom domain

Prod answers on `tastebase.design`, a zone on the same Cloudflare account, attached to the `tastebase` Worker as a
Workers custom domain (dashboard: Workers & Pages > tastebase > Settings > Domains & Routes; Cloudflare makes the DNS
record and certificate). It is attached by hand, not in `alchemy.run.ts`: a Worker without a `domain` prop leaves
attachments made outside Alchemy alone, and declaring it would need CI's token to have zone access. The old
`workers.dev` host keeps answering, so MCP clients set up with it still work; pages name `tastebase.design` as their
canonical URL. Moving to another domain: attach it, then change `DOMAIN` in `alchemy.run.ts` and every
`tastebase.design` URL.
