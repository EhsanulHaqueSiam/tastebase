import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter((f) => f && existsSync(f) && lstatSync(f).isFile());
const text = (f: string) => readFileSync(f, "utf8");
const source = tracked.filter((f) => /\.(ts|tsx|mjs|astro)$/.test(f) && !/\.test(-util)?\.ts$/.test(f));
const using = (re: RegExp, within = /./) => source.filter((f) => within.test(f) && re.test(text(f)));

test("no tracked file holds a credential", () => {
  const secret = /\b(sk_live_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}|npm_[A-Za-z0-9]{36}|tb_sk_[a-km-np-z2-9]{24}|sk-ant-[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  assert.deepEqual(tracked.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && f !== ".env.example"), [], "keep .env out of git");
  assert.deepEqual(tracked.filter((f) => !/\.(webp|png|mp4|woff2?|ico|jpg)$/.test(f) && secret.test(text(f))), []);
});

test("KV is written by the hourly job and the form limiter only: the free plan allows 1,000 writes a day", () => {
  assert.deepEqual(using(/\bSTATS\??\.put\(/, /^site\/src\//), ["site/src/lib/cron.ts", "site/src/pages/api/forms.ts"]);
});

test("Analytics Engine is written in two places, whose contents site/src/lib/routes.test.ts checks", () => {
  assert.deepEqual(using(/writeDataPoint\(/), ["site/src/pages/api/hit.ts", "site/src/pages/mcp.ts"]);
});

test("native image code stays in the build, since a Worker cannot run it", () => {
  assert.deepEqual(using(/from "(sharp|satori)"/, /^(src|site\/src)\//), []);
});

test("no page picks its format from Accept or the user agent, which would send static files through the Worker", () => {
  assert.deepEqual(using(/headers\.get\(["'](accept|user-agent)["']\)/i, /^site\/src\//), []);
});

test("caches key on a library's own text, not the library object that every stats update replaces", () => {
  assert.deepEqual(using(/new (Weak)?Map<Library\b/, /^(src|site\/src)\//), []);
});

test("every endless CSS animation stops under reduced motion", () => {
  const css = tracked.filter((f) => /^site\/src\/.*\.(css|astro|tsx)$/.test(f) && /animation[^;}]*\binfinite\b/.test(text(f)));
  assert.deepEqual(css.filter((f) => !/prefers-reduced-motion/.test(text(f))), []);
});

test("every relative link in the repo's own Markdown resolves", () => {
  const docs = tracked.filter((f) => f.endsWith(".md"));
  const broken = docs.flatMap((f) => [...text(f).matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)/g)].filter(([, to]) => !existsSync(join(dirname(f), to!))).map(([, to]) => `${f} -> ${to}`));
  assert.deepEqual(broken, []);
});

// An ablation on two real tasks (three runs each) found that more instructions did not make better code. A rule that
// matters belongs in a test, a type or a script's error message. AGENTS.md holds only what those cannot catch.
test("instructions for agents stay short, and new prose has to earn its place here", () => {
  const prose = tracked.filter((f) => /\.mdx?$|\.mdc$|(^|\/)\.(cursorrules|windsurfrules)$|^\.(agents|claude|cursor|codex)\//.test(f));
  assert.deepEqual(prose, [".github/pull_request_template.md", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "README.md", "docs/operations/deploy.md", "skills/tastebase/SKILL.md"]);
  assert.equal(text("CLAUDE.md").trim(), "@AGENTS.md");
  assert.ok(text("AGENTS.md").length <= 1000, `AGENTS.md is ${text("AGENTS.md").length} characters`);
});
