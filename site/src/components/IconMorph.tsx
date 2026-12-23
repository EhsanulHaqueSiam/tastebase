import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

export function IconMorph({ k, children }: { k: string; children: ReactNode }) {
  return (
    <span className="relative inline-grid size-4 place-items-center">
      <AnimatePresence initial={false}>
        <motion.span
          key={k}
          className="col-start-1 row-start-1 grid place-items-center"
          initial={{ opacity: 0, scale: 0.5, filter: "blur(4px)", rotate: -30 }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)", rotate: 0 }}
          exit={{ opacity: 0, scale: 0.5, filter: "blur(4px)", rotate: 30 }}
          transition={{ type: "spring", duration: 0.35, bounce: 0.25 }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
