import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TextMorph } from "torph/react";
import { haptic } from "../lib/haptics.ts";
import { IconMorph } from "./IconMorph.tsx";

export function CopyButton({ value, label = "Copy", className = "", quiet, solid }: { value: string; label?: string; className?: string; quiet?: boolean; solid?: boolean }) {
  const [done, setDone] = useState(false);
  const t = useRef<number>(undefined);
  const onClick = async () => {
    await navigator.clipboard?.writeText(value).catch(() => {});
    setDone(true);
    haptic("success");
    if (!quiet) toast("Copied", { description: value });
    clearTimeout(t.current);
    t.current = window.setTimeout(() => setDone(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`press inline-flex items-center gap-1.5 ${solid ? "bg-fg font-semibold text-bg hover:opacity-90" : "h-8 rounded-lg bg-s3 px-2.5 text-[12.5px] font-medium text-fg2 hover:bg-fg hover:text-bg"} ${className}`}
    >
      <IconMorph k={done ? "y" : "n"}>{done ? <Check size={14} /> : <Copy size={14} />}</IconMorph>
      <TextMorph>{done ? "Copied" : label}</TextMorph>
    </button>
  );
}
