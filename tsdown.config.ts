import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "tsdown";

// The CLI carries its dependencies, so `npx tastebase` downloads one package instead of 96 and Node opens one file.
// Anything new in the bundle fails the build until it is listed here.
const bundled = ["@modelcontextprotocol/sdk", "ajv", "ajv-formats", "fast-deep-equal", "fast-uri", "json-schema-traverse", "zod", "zod-to-json-schema"];

export default defineConfig({
  entry: ["src/cli.ts"],
  format: "esm",
  platform: "node",
  target: "node20",
  clean: true,
  deps: { onlyBundle: bundled },
  plugins: [
    {
      name: "tastebase:licenses",
      generateBundle(_, output) {
        const dirs = new Set(Object.values(output).flatMap((c) => (c.type === "chunk" ? c.moduleIds : [])).flatMap((id) => id.match(/^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/)?.[0] ?? []));
        const source = [...dirs].sort().map((dir) => {
          const { name, version, license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
          const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
          if (!file) throw new Error(`${name} has no license file to ship`);
          return `${name}@${version} (${license})\n\n${readFileSync(join(dir, file), "utf8").trim()}\n`;
        }).join("\n---\n\n");
        this.emitFile({ type: "asset", fileName: "THIRD-PARTY-LICENSES.txt", source });
      },
    },
  ],
});
