"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FilePlus2, FileText, Sparkles } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import TypingStudioWorkspace from "@/components/typing/TypingStudioWorkspace";
import ProblemRegisterWorkspace from "@/components/problems/ProblemRegisterWorkspace";
import ProblemCreateWorkspace from "@/components/problems/ProblemCreateWorkspace";

type ProblemStudioTab = "typing" | "register" | "create";

export default function ProblemStudioPage() {
  const { state } = useUnidesk();
  const [activeTab, setActiveTab] = useState<ProblemStudioTab>("typing");
  const [selectedSeedIds, setSelectedSeedIds] = useState<string[]>([]);

  function handleSendToCreate(problemIds: string[]) {
    setSelectedSeedIds(problemIds.slice(0, 8));
    setActiveTab("create");
  }

  return (
    <div className="space-y-7">
      {/* Header + 3-Tab Switcher */}
      <div className="no-print flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            04 — <ScrambleText text="PROBLEMS STUDIO · TYPING / REGISTER / CREATE" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            문제 스튜디오
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("typing")}
            className={`inline-flex items-center gap-1.5 pb-1.5 transition-colors ${
              activeTab === "typing"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            <FileText size={13} />
            시험지 타이핑
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("register")}
            className={`inline-flex items-center gap-1.5 pb-1.5 transition-colors ${
              activeTab === "register"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            <FilePlus2 size={13} />
            문제 등록
            <span className="font-mono-tabular text-[10px] text-[#757575]">
              ({state.problems.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className={`inline-flex items-center gap-1.5 pb-1.5 transition-colors ${
              activeTab === "create"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            <Sparkles size={13} />
            문제 만들기
            {selectedSeedIds.length > 0 && (
              <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-white">
                시드 {selectedSeedIds.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 3-Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === "typing" && (
          <motion.div
            key="typing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <TypingStudioWorkspace />
          </motion.div>
        )}

        {activeTab === "register" && (
          <motion.div
            key="register"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProblemRegisterWorkspace onSendToCreate={handleSendToCreate} />
          </motion.div>
        )}

        {activeTab === "create" && (
          <motion.div
            key="create"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProblemCreateWorkspace
              selectedSeedIds={selectedSeedIds}
              onChangeSeedIds={setSelectedSeedIds}
              onGoRegister={() => setActiveTab("register")}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
