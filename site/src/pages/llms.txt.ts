import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { APIRoute } from "astro";
import { createServer } from "../../../src/mcp.ts";
import { aesthetics, libraries } from "../lib/server.ts";

export const prerender = true;

const ORIGIN = "https://tastebase.design";
const MCP = `${ORIGIN}/mcp`;
const SKILL = `${ORIGIN}/skill.md`;
const REPO = "EhsanulHaqueSiam/tastebase";

export const GET: APIRoute = async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(libraries, aesthetics, "llms.txt").connect(a);
  const client = new Client({ name: "llms.txt", version: "0" });
  await client.connect(b);
  const { tools } = await client.listTools();
  await client.close();

  const text = `# tastebase

> Choose UI components for a task and a look. Browse ${libraries.length} libraries and ${aesthetics.length} looks. Sign in for personal recommendations.

## Set up

When the user requests setup, follow the steps for their client. Skip anything already installed. Ask them to restart the agent when you finish.

### Claude Code

Install the plugin to get the skill and hosted MCP server.

\`\`\`bash
claude plugin marketplace add ${REPO} --sparse .claude-plugin skills
claude plugin install tastebase@tastebase
\`\`\`

### Codex

Connect the hosted server and install the skill globally.

\`\`\`bash
codex mcp add tastebase --url ${MCP}
npx -y skills add ${REPO} --skill tastebase --agent codex --global --yes
\`\`\`

### Cursor

Add \`"tastebase": {"url": "${MCP}"}\` under \`mcpServers\` in \`~/.cursor/mcp.json\`.

### Other clients

Add a Streamable HTTP MCP server named \`tastebase\` at ${MCP}. To run the server locally over stdio, use \`npx -y tastebase@latest\`.

The server includes instructions. Most clients can also install the optional skill with \`npx -y skills add ${REPO} --skill tastebase\`.

## Sign in

Sign in when the user asks or wants to save preferences across projects. The \`plan\` and \`pick\` tools apply saved defaults and favour liked libraries. They and \`get\` exclude hidden items. The \`taste\` tool saves preferences to the account.

\`\`\`bash
npx -y tastebase@latest login
\`\`\`

Run the command in the background or allow at least ten minutes. It opens a browser and prints an approval link and code. Show both to the user immediately. Ask them to check that the codes match before approving.

If the user already has a key, \`npx -y tastebase@latest login --token <key>\` skips the browser. The CLI saves the key in \`~/.config/tastebase/key\` by default. Keep keys out of client settings.

### Connect a signed-in client

- For Claude Code, run \`claude plugin marketplace update tastebase && claude plugin update tastebase@tastebase\`. The plugin reads the saved key.
- For Codex, replace the hosted connection with \`codex mcp remove tastebase; codex mcp add tastebase -- npx -y tastebase@latest\`.
- For Cursor and other clients, run \`npx -y tastebase@latest\` over stdio. The CLI forwards signed-in requests to ${MCP}.

Ask the user to restart the agent. Run \`npx -y tastebase@latest logout\` to sign out on this machine.

For direct requests, send \`Authorization: Bearer <key>\` to ${MCP}, \`${ORIGIN}/api/plan?brief=...\` or \`${ORIGIN}/api/pick?q=...\`.

## Update

Check the skill version in the hosted server instructions. If the local skill has a different version or none, update it using the original installation method. Then ask the user to restart the agent.

- For the Claude Code plugin, run \`claude plugin marketplace update tastebase && claude plugin update tastebase@tastebase\`.
- For the skills CLI, run \`npx -y skills update tastebase --global --yes\`.
- For an older manual install, remove only the tastebase skill folder under \`~/.claude/skills\` or \`~/.codex/skills\` and follow the setup steps above. In Claude Code, run \`claude mcp remove --scope user tastebase\` to avoid duplicating the server the plugin provides.

## Use

Follow the installed skill (${SKILL}) or the server instructions. Read the project and respect its dependency constraints.

${tools.map((t) => `- ${t.name}: ${t.description}`).join("\n")}

Browse libraries at ${ORIGIN}/browse
Compare looks and their recommendations at ${ORIGIN}/looks
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
