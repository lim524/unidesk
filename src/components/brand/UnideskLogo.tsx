"use client";

import { motion } from "framer-motion";

interface UnideskLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  tagline?: string;
}

const TEXT_SIZES = {
  sm: "text-[16px]",
  md: "text-[19px]",
  lg: "text-[26px]",
};

export function UnideskLogo({
  size = "md",
  showTagline = false,
  tagline = "AI Academy Desk Seoul, Korea.",
}: UnideskLogoProps) {
  return (
    <div className="inline-flex items-baseline gap-3 select-none">
      <motion.span
        whileHover={{ letterSpacing: "-0.02em" }}
        transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
        className={`${TEXT_SIZES[size]} inline-flex items-center font-bold tracking-[-0.045em] text-black leading-none`}
      >
        <span className="text-[#540FA7]">u</span>
        <span>nidesk</span>
        <span
          aria-hidden="true"
          className="ml-0.5 inline-block h-[0.24em] w-[0.24em] translate-y-[0.18em] bg-[#540FA7]"
        />
      </motion.span>

      {showTagline && (
        <span className="hidden text-[11px] font-normal tracking-[-0.01em] text-[#757575] sm:inline">
          {tagline}
        </span>
      )}
    </div>
  );
}
