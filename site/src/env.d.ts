/// <reference types="astro/client" />
import type { WebsiteEnv } from "../../alchemy.run.ts";

declare global {
  const __BUILD__: string;
}

declare module "cloudflare:workers" {
  namespace Cloudflare {
    interface Env extends WebsiteEnv {}
  }
}
