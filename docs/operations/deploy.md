# Deploying

## Stages

A push to `main` deploys production at https://tastebase.design when `DEPLOY_ENABLED`
is true. To redeploy `main`, run **Deploy** manually. Select **force** only to redeploy
unchanged resources too.

Preview runs PR code with CI credentials. Apply `preview` only to a trusted PR in this
repository. Find the URL in the PR comment. Removing the label or closing the PR destroys
the preview.

## Deploy from a local checkout

Local deployments and CI share Alchemy state. Both `pnpm plan` and `pnpm run deploy` target production.
Inspect the plan before applying it. Use `run` because pnpm has its own `deploy` command.

```sh
pnpm plan
pnpm run deploy
pnpm probe https://tastebase.design
pnpm logs
```

## One-time CI setup

Enable **Account API Token Provisioning** during Cloudflare OAuth. To change an existing
profile, run `sh scripts/with-env.sh pnpm alchemy profile edit --reconfigure Cloudflare`.
A token profile needs **Account API Tokens Write**. Keep **Secrets Store Write** on the
CI token so it can bind the Alchemy state store's credential.

Set `STATS_GITHUB_TOKEN` and the [Clerk keys](#sign-in) in `.env`. Review [the GitHub stack](../../stacks/github.ts) before applying it.
Use `prod` on every machine to update the same CI resources.

```sh
GITHUB_ACCESS_TOKEN="$(gh auth token)" sh scripts/with-env.sh pnpm alchemy deploy --config stacks/github.ts --stage prod
```

After changing provider keys or editor access, reapply this stack and redeploy the affected
stages. Add branch protection and required deployment reviewers when the repository plan allows.

### Publish the CLI

Enable npm 2FA before setting up trusted publishing. No stored npm token is needed.
Enable automatic publishes only after npm accepts the workflow.

```sh
npm trust github tastebase --repo EhsanulHaqueSiam/tastebase --file deploy.yml --allow-publish
gh variable set NPM_PUBLISH_ENABLED --body true
```

Until then, bump the minor version in `package.json`, merge the change, and run
`pnpm build && npm publish` from `main`. Reserve the patch number for CI's workflow run
number. Otherwise a later publish could move `latest` to a lower version.

## Sign-in

Clerk runs sign-in. Laptops and previews use its development instance and need no OAuth apps. Production uses its own instance.
A production deploy stops if its Clerk keys are missing, because the site would otherwise
run signed out.

### Set up production

Do these before merging a change that needs them. Merging deploys.

1. In the Clerk dashboard, create the production instance for `tastebase.design`. Add the DNS
   records it lists on **Domains** to the Cloudflare zone, each set to **DNS only**. Then deploy
   the certificates.
2. Under **SSO connections**, enable each provider with your own credentials. Create a new
   GitHub OAuth app with the callback URL Clerk shows. A GitHub app has one callback, so
   changing the old app would break sign-in on the version still live.
3. Turn off password and email code sign-in, and make name fields optional. The site offers only social providers.
4. Copy the publishable key, secret key and PEM public key to `CLERK_LIVE_PUBLISHABLE_KEY`,
   `CLERK_LIVE_SECRET_KEY` and `CLERK_LIVE_JWT_KEY` in `.env`. List the enabled
   providers in `CLERK_PROVIDERS`. [Update CI](#one-time-ci-setup).

### Accounts from before Clerk

Everyone signs in once more. [clerk-user.ts](../../site/src/lib/clerk-user.ts) then finds
their old row by the provider account id in better-auth's `account` table, or by an address
both sides verified. Hearts, folders, reviews and agent keys stay. Agents stay connected.
Keep the `account` table until returning users have signed in. The `session` and
`verification` tables are unused.

## Editor's picks

Set `ADMIN_EMAILS` in `.env` to a comma-separated list of verified sign-in addresses.
[Update CI](#one-time-ci-setup) and redeploy production. Individual picks need no deploy.
Allow two minutes for browser caches to expire.

## How users get updates

After publication, run `npx -y tastebase@latest` for the latest CLI. To update a local
skill copy, follow **Update** in [llms.txt](https://tastebase.design/llms.txt).

Check an open tab across a deploy. It may still reference scripts the new build removed.

## Custom domain

Attach the same-account zone by hand under **Workers & Pages** > **tastebase** >
**Settings** > **Domains & Routes**. Cloudflare provisions DNS and the certificate.
Leave `domain` unset in `alchemy.run.ts` so CI needs no zone permissions.
Keep the old `workers.dev` host active for existing MCP clients.

When moving, attach the new domain first. Then update `DOMAIN` in `alchemy.run.ts`,
the remaining `tastebase.design` URLs, and the domain in Clerk.
