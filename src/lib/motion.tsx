import { motion, AnimatePresence, useReducedMotion, type Variants } from "framer-motion";
import { type ReactNode } from "react";
import {
  EASE,
  pageVariants,
  springSnappy,
  staggerContainer,
  staggerItem,
} from "@/lib/motion-constants";

/**
 * Orchestra AI — shared motion primitives.
 *
 * Goal: a single, consistent animation language (timing, easing, distances)
 * used everywhere instead of bespoke CSS keyframes per page. Built on
 * framer-motion so we get spring physics, shared-layout transitions, exit
 * animations, and scroll-triggered reveals "for free".
 *
 * Respects prefers-reduced-motion automatically via useReducedMotion().
 */

/** Wrap a route's page content. Animates in on mount and out on route change. */
export function PageTransition({ id, children }: { id: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={!reduce}>
      <motion.div
        key={id}
        variants={reduce ? undefined : pageVariants}
        initial="initial"
        animate="enter"
        exit="exit"
        className="space-y-4"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/* ---------------- Reveal-on-mount / reveal-on-scroll ---------------- */

const revealVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

/**
 * Fades + lifts content into place. Animates once when it first enters the
 * viewport, so long pages feel alive as you scroll instead of all firing
 * at once on mount.
 */
export function Reveal({
  children,
  delay = 0,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: "div" | "section";
}) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      variants={revealVariants}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-40px" }}
      transition={{ delay }}
    >
      {children}
    </Comp>
  );
}

/* ---------------- Stagger groups (grids, lists) ---------------- */

/** Wrap a grid/list of cards; each direct <StaggerItem> reveals in sequence. */
export function StaggerGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={staggerContainer}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-40px" }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={staggerItem}>
      {children}
    </motion.div>
  );
}

/* ---------------- Micro-interactions ---------------- */

/** Subtle press/hover feedback for clickable surfaces (cards, rows, buttons). */
export function Pressable({
  children,
  className,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <motion.div
      className={className}
      onClick={onClick}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.98, y: 0 }}
      transition={springSnappy}
    >
      {children}
    </motion.div>
  );
}
