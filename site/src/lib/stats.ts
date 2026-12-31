import { useEffect, useState } from "react";
import type { Stats } from "../../../src/trending.ts";

let pending: Promise<Stats> | undefined;
export function useStats(): Stats | undefined {
  const [stats, setStats] = useState<Stats>();
  useEffect(() => {
    pending ??= fetch("/api/stats").then((r) => r.json() as Promise<Stats>).catch(() => ({}));
    void pending.then(setStats);
  }, []);
  return stats;
}
