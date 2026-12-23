import { refuseUnmerged } from "./stage.ts";

try {
  refuseUnmerged();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
