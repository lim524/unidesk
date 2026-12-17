"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-*";

export function ScrambleText({
  text,
  className = "",
  triggerKey,
}: {
  text: string;
  className?: string;
  triggerKey?: string | number;
}) {
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    let frame = 0;
    const totalFrames = Math.min(22, Math.max(10, text.length));
    const timer = window.setInterval(() => {
      frame += 1;
      const resolvedCount = Math.floor((frame / totalFrames) * text.length);
      const next = text
        .split("")
        .map((ch, idx) => {
          if (ch === " " || ch === "·" || ch === "\n") return ch;
          if (idx < resolvedCount) return ch;
          return SCRAMBLE_CHARS[(idx * 7 + frame * 3) % SCRAMBLE_CHARS.length];
        })
        .join("");
      setDisplay(next);
      if (frame >= totalFrames) {
        setDisplay(text);
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [text, triggerKey]);

  return <span className={className}>{display}</span>;
}

export function RollLink({
  href,
  label,
  active = false,
  className = "",
  onClick,
}: {
  href: string;
  label: string;
  active?: boolean;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      data-text={label}
      className={`c-roll text-[13px] tracking-[-0.01em] transition-colors ${
        active ? "font-medium text-black" : "text-[#8C8C8C] hover:text-black"
      } ${className}`}
    >
      <span>{label}</span>
    </Link>
  );
}

export function LiveKstClock({ className = "" }: { className?: string }) {
  const [time, setTime] = useState<{ hh: string; mm: string; ss: string } | null>(null);

  useEffect(() => {
    const update = () => {
      const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
      setTime({
        hh: String(kst.getUTCHours()).padStart(2, "0"),
        mm: String(kst.getUTCMinutes()).padStart(2, "0"),
        ss: String(kst.getUTCSeconds()).padStart(2, "0"),
      });
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!time) {
    return <span className={`font-mono-tabular text-[11px] text-[#757575] ${className}`}>--:--:--</span>;
  }

  return (
    <span className={`font-mono-tabular text-[11px] text-[#757575] ${className}`}>
      {time.hh}
      <span className="animate-colon">:</span>
      {time.mm}
      <span className="animate-colon">:</span>
      {time.ss}
    </span>
  );
}
