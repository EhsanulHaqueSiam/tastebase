# Performance and load

Start `pnpm serve` for a local production build with a populated account.
Run these checks in another terminal.

```sh
pnpm bench local
pnpm load local
pnpm agent local
pnpm cpu
pnpm bombadil local
```

Use a [PR preview](deploy.md#stages) for network latency and Cloudflare's startup limit.
Test traffic consumes the shared account quota. Use `local` for signed-in dashboard and
account coverage. Bombadil also works against `pnpm dev`.

## Compare revisions

- Report timings with `--jobs 1`. Parallel pages compete for CPU. For a quick check,
  use `pnpm bench local --runs 1 --jobs 4 --only atlas,home`.
- Alternate revisions when comparing `pnpm cpu` runs. Machine load can inflate thread
  CPU time. Leave headroom for slower Worker cores.
- Treat the interaction score as an estimate for a settled page. A click during hydration
  measures startup work too. Headless Chrome can delay presentation for seconds, so the
  INP estimate ends with main-thread work and excludes that delay.

For slow pages, check the report in `bench-results/` and run
`node --experimental-strip-types scripts/requests.ts <url>` to find the largest downloads.

For a Bombadil failure, run its printed `--reproduce` command and open the trace with
`npx bombadil browser inspect`. If a dev hydration warning shows only `aria-hidden`
or `data-aria-hidden`, check whether Vaul opened a sheet before the page beneath it hydrated.
Confirm those attributes disappear on close and retest on the production build.

## Free plan capacity

Estimate daily visits by subtracting MCP and other Worker calls from 100,000, then dividing
by measured Worker calls per visit. At three calls per visit, 30,000 visits leave 10,000
calls for other traffic. Include searches, plan demos, the command palette, shared folders,
and screenshot matches. When the quota runs out, API and MCP requests fail until midnight UTC.
Prerendered pages and other static assets still load.

Check these limits separately.

- Watch Analytics Engine writes as MCP traffic grows. One plan can record several picks.
- Count D1 reads for public picks and shared folders as well as signed-in requests.
- Estimate KV reads across isolates. Each isolate has its own cache.
- Screenshot matching spends the daily Workers AI allowance, which resets at midnight UTC.

If requests approach the limit, consider Cache Rules for public responses on the custom domain.
