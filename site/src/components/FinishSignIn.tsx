import { useEffect } from "react";
import { completeSignIn } from "../lib/saved.ts";

export default function FinishSignIn() {
  useEffect(() => void completeSignIn().then((to) => location.replace(to)), []);
  return (
    <section className="grid min-h-svh place-items-center px-4">
      <p role="status" className="text-[15px] text-fg2">Signing you in</p>
    </section>
  );
}
