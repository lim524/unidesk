"use client";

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
    <div className="group inline-flex items-baseline gap-3 pr-1 select-none">
      <span
        className={`${TEXT_SIZES[size]} pointer-events-none inline-flex items-center font-bold leading-none tracking-[-0.045em] text-black transition-[letter-spacing] duration-300 ease-[cubic-bezier(0.19,1,0.22,1)] group-hover:tracking-[-0.02em]`}
      >
        <span className="text-accent">u</span>
        <span>nidesk</span>
        <span
          aria-hidden="true"
          className="ml-0.5 inline-block h-[0.24em] w-[0.24em] translate-y-[0.18em] bg-accent"
        />
      </span>

      {showTagline && (
        <span className="pointer-events-none hidden text-[11px] font-normal tracking-[-0.01em] text-[#757575] sm:inline">
          {tagline}
        </span>
      )}
    </div>
  );
}
