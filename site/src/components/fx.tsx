import { MeshGradient } from "@paper-design/shaders-react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { ArrowRight } from "lucide-react";
import { type ComponentProps, type PointerEvent, type ReactNode } from "react";

/** Mesh gradient. Paper Shaders already pauses offscreen; we also stop it under reduced motion, which it ignores. */
export function ShaderBg({ colors, className, speed = 0.25 }: { colors: string[]; className?: string; speed?: number }) {
  const reduce = useReducedMotion();
  return (
    <div className={className} aria-hidden>
      <MeshGradient colors={colors} distortion={0.8} swirl={0.35} grainOverlay={0.12} speed={reduce ? 0 : speed} maxPixelCount={1920 * 1080} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

export function Magnetic({ children, strength = 0.3 }: { children: ReactNode; strength?: number }) {
  const reduce = useReducedMotion();
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 18, mass: 0.5 });
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 18, mass: 0.5 });
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.left - r.width / 2) * strength);
    y.set((e.clientY - r.top - r.height / 2) * strength);
  };
  return (
    <motion.span style={{ x, y }} className="inline-block" onPointerMove={move} onPointerLeave={() => (x.set(0), y.set(0))}>
      {children}
    </motion.span>
  );
}

export function SpotCard({ className = "", children, ...rest }: ComponentProps<"div">) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  return (
    <div onPointerMove={move} className={`spot ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, delay, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function ArrowLink({ solid, className = "", children, ...rest }: { solid?: boolean } & ComponentProps<"a">) {
  const fill = solid ? "text-bg [--cta-bg:var(--color-fg)] [--cta-hover:color-mix(in_srgb,var(--color-fg)_85%,var(--color-bg))]" : "text-fg [--cta-bg:var(--color-s3)] [--cta-hover:color-mix(in_srgb,var(--color-s3)_85%,var(--color-fg))]";
  return (
    <a className={`cta ${fill} ${className}`} {...rest}>
      <i aria-hidden />
      <ArrowRight size={16} aria-hidden />
      <span>{children}</span>
      <ArrowRight size={16} aria-hidden />
    </a>
  );
}
