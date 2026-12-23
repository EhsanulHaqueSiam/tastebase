import type { CSSProperties } from "react";
import type { Direction } from "../../../src/directions.ts";
import { declarations, FONTS } from "../lib/swatch.ts";

/** The same small screen in any look, so looks differ by eye and nothing else. */
export function LookScreen({ look: { colours: c, font, radius, card } }: { look: Direction }) {
  const r = Math.min(radius, 20), small = Math.min(radius, 12);
  const panel: CSSProperties = { background: c.surface, borderRadius: r, boxShadow: `inset 0 0 0 1px ${c.line}`, ...declarations(card) };
  return (
    <span aria-hidden className="flex min-h-[300px] flex-1 flex-col justify-between gap-6 overflow-hidden rounded-xl p-4 shadow-[inset_0_0_0_1px_var(--color-line)]" style={{ background: c.bg, color: c.text }}>
      <span className="flex items-center justify-between text-[12.5px]">
        <span style={FONTS[font]}>Acme</span>
        <span style={{ color: c.muted }}>Menu</span>
      </span>
      <span className="block">
        <span className="block text-[27px] leading-[1.08] text-balance" style={FONTS[font]}>Good to see you again</span>
        <span className="mt-2 block text-[13px] leading-snug" style={{ color: c.muted }}>Pick up where you left off, or start something new.</span>
        <span className="mt-4 inline-block px-4 py-2.5 text-[13px] font-semibold" style={{ background: c.accent, color: c.onAccent, borderRadius: small }}>Start something new</span>
      </span>
      <span className="block text-[12.5px]" style={panel}>
        {[["Saved for later", "3"], ["Finished", "12"]].map(([label, n], i) => (
          <span key={label} className="flex justify-between px-3 py-2.5" style={i ? { borderTop: `1px solid ${c.line}` } : undefined}>
            <span>{label}</span>
            <span className="tabular-nums" style={{ color: c.muted }}>{n}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
