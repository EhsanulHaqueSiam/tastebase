# Production setup

For people. These steps happen once, in dashboards no code in this repo can reach. The workflows in
[.github/workflows](../../.github/workflows) do the deploying, and `pnpm run deploy` refuses anything but merged `main`.

## Cloudflare and GitHub

Enable **Account API Token Provisioning** during Cloudflare OAuth. A token profile needs **Account API Tokens Write**.
Keep **Secrets Store Write** on the CI token so it can bind the Alchemy state store's credential.

After changing a provider key or `ADMIN_EMAILS` in `.env`, apply [the GitHub stack](../../stacks/github.ts) and redeploy.
Always use the stage `prod`, so every machine updates the same CI resources.

```sh
GITHUB_ACCESS_TOKEN="$(gh auth token)" sh scripts/with-env.sh pnpm alchemy deploy --config stacks/github.ts --stage prod
```

## npm

Enable 2FA, then let the workflow publish. No npm token is stored. CI owns the patch number, so bump only the minor
version by hand.

```sh
npm trust github tastebase --repo EhsanulHaqueSiam/tastebase --file deploy.yml --allow-publish
gh variable set NPM_PUBLISH_ENABLED --body true
```

## Clerk

Do this before merging a change that needs it, because merging deploys.

1. Create the production instance for `tastebase.design`. Add the DNS records under **Domains** to the Cloudflare zone,
   each set to **DNS only**. Then deploy the certificates.
2. Under **SSO connections**, enable each provider with your own credentials. Create a new GitHub OAuth app: an app has
   one callback URL, so changing the old one breaks sign-in on the version still live.
3. Turn off password and email code sign-in, and make name fields optional.
4. Put the publishable key, secret key and PEM public key in `.env` as `CLERK_LIVE_PUBLISHABLE_KEY`,
   `CLERK_LIVE_SECRET_KEY` and `CLERK_LIVE_JWT_KEY`. List the providers in `CLERK_PROVIDERS`. Apply the GitHub stack.

## Custom domain

Attach the zone by hand under **Workers & Pages** > **tastebase** > **Settings** > **Domains & Routes**, so CI needs no
zone permissions. When moving, attach the new domain first. Then change `DOMAIN` in `alchemy.run.ts`, the remaining
`tastebase.design` URLs and the domain in Clerk. Keep `workers.dev` answering for connected MCP clients.
