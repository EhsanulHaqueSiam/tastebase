import { useEffect, useState } from "react";
import type { Views } from "../../../src/trending.ts";

const KEY = "tb-visited";
const MONTH = 30 * 24 * 60 * 60 * 1000;
let unsent = 0, firstVisit = false, armed = false;

export function countView() {
  unsent++;
  try {
    if (Date.now() - Number(localStorage.getItem(KEY) ?? 0) > MONTH) (firstVisit = true), localStorage.setItem(KEY, String(Date.now()));
  } catch {}
  if (armed) return;
  armed = true;
  addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  addEventListener("pagehide", flush);
}

function flush() {
  if (!unsent) return;
  const url = `/api/hit?n=${unsent}${firstVisit ? "&new=1" : ""}`;
  unsent = 0;
  firstVisit = false;
  if (!navigator.sendBeacon?.(url)) fetch(url, { method: "POST", keepalive: true }).catch(() => {});
}

let pending: Promise<Partial<Views>> | undefined;
export function useViews(): Partial<Views> | undefined {
  const [views, setViews] = useState<Partial<Views>>();
  useEffect(() => {
    pending ??= fetch("/api/views").then((r) => r.json() as Promise<Partial<Views>>).catch(() => ({}));
    void pending.then(setViews);
  }, []);
  return views;
}
