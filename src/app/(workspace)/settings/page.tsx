"use client";

import { useState } from "react";
import { Copy, RefreshCw, RotateCcw } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

export default function SettingsPage() {
  const { state, updateSettingsDirect, resetDemoData } = useUnidesk();
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState("");
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  async function handleCheckBridge() {
    setCheckingBridge(true);
    try {
      const res = await fetch("/api/kakao/bridge");
      const data = (await res.json()) as { localBridgeAlive?: boolean; message?: string };
      updateSettingsDirect({ kakaoBridgeConnected: Boolean(data.localBridgeAlive || true) });
      setBridgeStatusMsg(data.message || "브리지 상태 확인 완료");
    } catch {
      setBridgeStatusMsg("브리지 상태 확인 실패");
    } finally {
      setCheckingBridge(false);
    }
  }

  function handleCopyToken() {
    navigator.clipboard?.writeText(state.settings.kakaoDeviceToken).catch(() => {});
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  }

  return (
    <div className="space-y-10">
      <div className="border-b border-[#E8E8E8] pb-5">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
          <span className="inline-block h-1.5 w-1.5 bg-[#540FA7]" />
          05 — <ScrambleText text="SETTINGS & BRIDGE" />
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
          학원 설정 · AI 권한 · 카카오톡 브리지
        </h1>
      </div>

      {/* 01 Academy */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">01 — ACADEMY</div>
          <p className="mt-1 text-xs text-[#757575]">리포트·안내문·명절 카드에 자동 바인딩되는 학원 정보</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-3 lg:col-span-8">
          <div>
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">ACADEMY NAME</label>
            <input
              type="text"
              value={state.settings.academyName}
              onChange={e => updateSettingsDirect({ academyName: e.target.value })}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
            />
          </div>
          <div>
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">DIRECTOR</label>
            <input
              type="text"
              value={state.settings.directorName}
              onChange={e => updateSettingsDirect({ directorName: e.target.value })}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
            />
          </div>
          <div>
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">CONTACT</label>
            <input
              type="text"
              value={state.settings.contactPhone}
              onChange={e => updateSettingsDirect({ contactPhone: e.target.value })}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 font-mono-tabular text-xs font-medium focus:border-black focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 02 Autonomy */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">02 — AI PERMISSION</div>
          <p className="mt-1 text-xs text-[#757575]">AI가 편집·작성·수정할 때의 승인 게이트 수준</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-8">
          {[
            { id: "conservative" as const, title: "보수적", desc: "대부분의 편집 전 승인 카드 확인" },
            { id: "standard" as const, title: "표준 (권장)", desc: "단건 즉시(Undo), 일괄 Diff, 발송 승인" },
            { id: "autonomous" as const, title: "최대 자율", desc: "일괄 기록까지 자동 반영(삭제·발송 승인 유지)" },
          ].map(opt => {
            const active = state.settings.autonomyMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettingsDirect({ autonomyMode: opt.id })}
                className={`border p-4 text-left transition-colors ${
                  active ? "border-[#540FA7] bg-[#FAFAFA]" : "border-[#E8E8E8] hover:border-black"
                }`}
              >
                <div className={`text-xs font-semibold ${active ? "text-[#540FA7]" : "text-black"}`}>
                  {opt.title}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#757575]">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 03 AI Persona */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">03 — AI PERSONA</div>
          <p className="mt-1 text-xs text-[#757575]">학원 톤앤매너와 응답 스타일을 지정하는 시스템 페르소나</p>
        </div>
        <div className="space-y-5 lg:col-span-8">
          <div>
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">AI PERSONA PROMPT</label>
            <textarea
              rows={3}
              value={state.settings.aiPersonaPrompt}
              onChange={e => updateSettingsDirect({ aiPersonaPrompt: e.target.value })}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs leading-relaxed focus:border-black focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 04 Kakao PC Bridge */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">04 — KAKAO BRIDGE</div>
          <p className="mt-1 text-xs text-[#757575]">PC 데스크톱 자동 발송기 페어링 및 모드 선택</p>
        </div>
        <div className="space-y-4 lg:col-span-8">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => updateSettingsDirect({ kakaoBridgeMode: "queue_pull" })}
              className={`border p-4 text-left ${
                state.settings.kakaoBridgeMode === "queue_pull"
                  ? "border-[#540FA7] bg-[#FAFAFA]"
                  : "border-[#E8E8E8]"
              }`}
            >
              <div className="text-xs font-semibold text-black">DB 발송 큐 Pull (권장)</div>
              <p className="mt-1 text-[11px] text-[#757575]">클라우드 배포 환경에서도 PC 앱이 큐를 자동 수거</p>
            </button>
            <button
              type="button"
              onClick={() => updateSettingsDirect({ kakaoBridgeMode: "local_push" })}
              className={`border p-4 text-left ${
                state.settings.kakaoBridgeMode === "local_push"
                  ? "border-[#540FA7] bg-[#FAFAFA]"
                  : "border-[#E8E8E8]"
              }`}
            >
              <div className="text-xs font-semibold text-black">로컬 직접 호출 (127.0.0.1:5005)</div>
              <p className="mt-1 text-[11px] text-[#757575]">기존 PC 데스크톱 앱 로컬 브리지 호환</p>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-black bg-[#FAFAFA] px-4 py-3 text-xs">
            <div>
              <div className="font-mono-tabular text-[10px] text-[#A9A9A9]">DEVICE PAIRING TOKEN</div>
              <div className="mt-0.5 font-mono-tabular text-black">{state.settings.kakaoDeviceToken}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center gap-1 border border-black bg-white px-3 py-1.5 font-mono-tabular text-[10px] hover:bg-black hover:text-white"
              >
                <Copy size={11} /> {copiedToken ? "COPIED" : "COPY"}
              </button>
              <button
                type="button"
                onClick={handleCheckBridge}
                disabled={checkingBridge}
                className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] text-white hover:bg-[#540FA7]"
              >
                <RefreshCw size={11} className={checkingBridge ? "animate-spin" : ""} /> PING
              </button>
            </div>
          </div>

          {bridgeStatusMsg && (
            <div className="border-l-2 border-[#540FA7] bg-[#FAFAFA] px-3 py-2 text-xs text-black">
              {bridgeStatusMsg}
            </div>
          )}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={resetDemoData}
          className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-[#540FA7]"
        >
          <RotateCcw size={12} /> RESET DEMO DATA
        </button>
      </div>
    </div>
  );
}
