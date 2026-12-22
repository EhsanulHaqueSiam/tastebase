# Deploying

## Stages

A push to `main` deploys production at https://tastebase.design when `DEPLOY_ENABLED`
is true. To redeploy `main`, run **Deploy** manually. Select **force** only to redeploy
unchanged resources too.

Preview runs PR code with CI credentials. Apply `preview` only to a trusted PR in this
repository. Find the URL in the PR comment. Removing the label or closing the PR destroys
the preview.

## From a laptop

CI and laptops share Alchemy state. Both `pnpm plan` and `pnpm run deploy` target production.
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

Set `STATS_GITHUB_TOKEN`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and `BETTER_AUTH_SECRET`
in `.env`. Review [the GitHub stack](../../stacks/github.ts) before applying it.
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

## Sign-in providers

Register `<origin>/api/auth/callback/<id>` with the provider. Use the exact origin from the
browser, including the port. Production uses `https://tastebase.design`, a preview uses
`https://tastebase-pr-<n>.ehsanulsiam.workers.dev`, and local development usually uses
`http://localhost:1337`.

**GitHub** uses `github`. Its OAuth app has one callback URL. Use separate apps for
local development, previews, and the old production `workers.dev` host.

Google and X require exact redirect URIs. Register production and localhost. Add a preview
URI only while testing it. A missing URI breaks sign-in even if the deploy succeeds.

**Google** uses `google`. In Google Cloud Console, create a project and publish an external
consent screen with the name tastebase, your support email, and only the `openid`, `email`,
and `profile` scopes. Create a web OAuth client. Register each JavaScript origin and its
redirect URI. Save the credentials in `.env` as `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

**X** uses `twitter`. In the X developer portal, create a project and a confidential OAuth
2.0 web app with **Read** access. Set the website to the production origin and register
the callbacks. Enable **Request email from users**. Use `https://tastebase.design/terms`
for both terms and privacy. Without email access, sign-in can leave a placeholder address.
Save the OAuth client ID and secret as `AUTH_X_ID` and `AUTH_X_SECRET` in `.env`.

## Editor's picks

Set `ADMIN_EMAILS` in `.env` to a comma-separated list of verified sign-in addresses.
[Update CI](#one-time-ci-setup) and redeploy production. Individual picks need no deploy.
Allow two minutes for browser caches to expire.

## How users get updates

CLI users can run `npx -y tastebase@latest`
after publication. Users with a local skill copy must update it separately using the
**Update** section in [llms.txt](https://tastebase.design/llms.txt).

Check an open tab across a deploy. It may still reference scripts the new build removed.

## Custom domain

Attach the same-account zone by hand under **Workers & Pages** > **tastebase** >
**Settings** > **Domains & Routes**. Cloudflare provisions DNS and the certificate.
Leave `domain` unset in `alchemy.run.ts` so CI needs no zone permissions.
Keep the old `workers.dev` host active for existing MCP clients.

When moving, attach the new domain first. Then update `DOMAIN` in `alchemy.run.ts`,
the remaining `tastebase.design` URLs, and the OAuth callbacks.
