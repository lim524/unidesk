"use client";

import { memo, useMemo } from "react";
import katex from "katex";
import { normalizeLatexForRender, splitMath } from "@/domains/typing/typing-model";

const TypingMath = memo(function TypingMath({ text }: { text: string }) {
  const renderedParts = useMemo(() => {
    return splitMath(text).map((part, i) => {
      if (!part.math) {
        return (
          <span key={i} style={{ whiteSpace: "pre-wrap" }}>
            {part.value}
          </span>
        );
      }
      const expr = normalizeLatexForRender(part.value);
      try {
        return (
          <span
            key={i}
            style={part.display ? { display: "block", textAlign: "center", margin: "12px 0" } : undefined}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(expr, {
                displayMode: part.display,
                throwOnError: true,
                trust: false,
                strict: "ignore",
              }),
            }}
          />
        );
      } catch {
        return (
          <mark
            key={i}
            title="수식 문법을 확인해 주세요"
            className="bg-[#FEF3C7] px-1 text-[#92400E]"
          >
            {part.value}
          </mark>
        );
      }
    });
  }, [text]);

  return <>{renderedParts}</>;
});

export default TypingMath;
