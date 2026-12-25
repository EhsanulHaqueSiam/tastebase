import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { accountAssets, shareCopies } from "./build.ts";

// No adapter here: Alchemy injects its Cloudflare adapter at build time (see ../alchemy.run.ts).
export default defineConfig({
  scopedStyleStrategy: "class",
  output: "server",
  build: { format: "file", inlineStylesheets: "always", concurrency: 4 },
  trailingSlash: "never",
  prefetch: false,
  integrations: [react(), accountAssets(), shareCopies()],
  vite: { plugins: [tailwindcss()], define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 12) ?? Date.now().toString(36)) } },
  devToolbar: { enabled: false },
});
