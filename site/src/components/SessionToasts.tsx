import { useEffect } from "react";
import { toast } from "sonner";
import { sharePage } from "../lib/utm.ts";

const KEY = "tb-toasts-shown";
const FIRST_MS = 8000, SHOWN_MS = 5000;

export default function SessionToasts() {
  useEffect(() => {
    if (/^\/(sponsor|submit|feedback)$/.test(location.pathname) || document.documentElement.hasAttribute("data-embed")) return;
    try {
      if (sessionStorage.getItem(KEY)) return;
      sessionStorage.setItem(KEY, "1");
    } catch {
      return;
    }
    const t = setTimeout(
      () =>
        toast("Enjoying tastebase?", {
          description: "Help someone else find it by sharing it.",
          duration: SHOWN_MS,
          action: { label: "Share", onClick: () => void sharePage("tastebase", "session-toast").then((r) => r === "copied" && toast("Link copied")) },
        }),
      FIRST_MS,
    );
    return () => clearTimeout(t);
  }, []);
  return null;
}
