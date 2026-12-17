"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { Camera, Check, Copy, LockKeyhole, LogOut, RefreshCw, RotateCcw } from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_ID,
  applyAccentPreset,
  type AccentPresetId,
} from "@/core/theme/accent-presets";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

export default function SettingsPage() {
  const { authMode, user, profile, workspace, serverPoints, updateProfile, signOut } = useAuth();
  const { state, updateSettingsDirect, resetDemoData } = useUnidesk();
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState("");
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [profileName, setProfileName] = useState(profile?.displayName || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");

  useEffect(() => {
    if (profile?.displayName) {
      setProfileName(profile.displayName);
    }
  }, [profile?.displayName]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profileName.trim()) return;
    setSavingProfile(true);
    setProfileMsg("");
    const err = await updateProfile({ fullName: profileName });
    setSavingProfile(false);
    setProfileMsg(err ? `저장 실패: ${err}` : "프로필 이름이 저장되었습니다.");
  }

  async function handleAvatarUpload(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileMsg("JPG, PNG, WebP 이미지만 업로드할 수 있습니다.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setProfileMsg("프로필 사진은 3MB 이하로 선택해 주세요.");
      return;
    }
    setSavingProfile(true);
    setProfileMsg("");
    try {
      const bitmap = await createImageBitmap(file);
      const size = 160;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d")!;
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = Math.floor((bitmap.width - side) / 2);
      const sy = Math.floor((bitmap.height - side) / 2);
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
      bitmap.close();
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      const err = await updateProfile({ avatarUrl: dataUrl });
      setProfileMsg(err ? `사진 저장 실패: ${err}` : "프로필 사진이 업데이트되었습니다.");
    } catch {
      setProfileMsg("이미지를 처리하지 못했습니다.");
    } finally {
      setSavingProfile(false);
    }
  }

  const activeAccentId = state.settings.accentColorId ?? DEFAULT_ACCENT_ID;

  function handleSelectAccent(id: AccentPresetId) {
    applyAccentPreset(id);
    updateSettingsDirect({ accentColorId: id });
  }

  async function handleCheckBridge() {
    setCheckingBridge(true);
    try {
      const res = await authFetch("/api/kakao/bridge");
      const data = (await res.json().catch(() => ({}))) as {
        localBridgeAlive?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setBridgeStatusMsg(data.error || `권한 확인 실패 (HTTP ${res.status})`);
        return;
      }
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
          <span className="inline-block h-1.5 w-1.5 bg-accent" />
          06 — <ScrambleText text="SETTINGS & BRIDGE" />
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
          학원 설정 · 포인트 색상 · AI 권한 · 카카오톡 브리지
        </h1>
      </div>

      {/* 00 Account, Profile & Security */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">00 — PROFILE &amp; SECURITY</div>
          <p className="mt-1 text-xs text-[#757575]">로그인 계정 프로필, 서버 JWT 인증 및 AI 포인트 보호 상태</p>
        </div>
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-xs">
            <div className="flex items-center gap-3.5">
              {profile?.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 border border-[#D1D1D1] object-cover"
                />
              ) : (
                <span className="inline-flex h-12 w-12 items-center justify-center bg-accent font-mono-tabular text-base font-bold text-accent-fg">
                  {(profile?.initial || state.settings.directorName.slice(0, 1) || "U").toUpperCase()}
                </span>
              )}
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-black">
                  {profile?.displayName || state.settings.directorName}
                </div>
                <div className="font-mono-tabular text-[11px] text-[#757575]">
                  {user?.email || "로컬 개발 모드 (Supabase 미설정)"}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono-tabular text-[10px] text-[#A9A9A9]">
                  <span className="inline-flex items-center gap-1 text-black">
                    <LockKeyhole size={11} className="text-accent" />
                    {authMode === "supabase" ? "JWT GUARD ACTIVE" : "LOCAL DEV"}
                  </span>
                  {workspace && <span>· {workspace.name} ({workspace.role})</span>}
                  <span>
                    · 잔액 {(serverPoints?.balance ?? state.settings.aiPointsBalance).toLocaleString()}P
                  </span>
                </div>
              </div>
            </div>

            {authMode === "supabase" && user && (
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 font-mono-tabular text-[10px] text-black transition-colors hover:border-black">
                  <Camera size={11} /> 사진 변경
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={savingProfile}
                    onChange={e => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void handleAvatarUpload(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex items-center gap-1.5 border border-black bg-white px-3 py-1.5 font-mono-tabular text-[10px] text-black transition-colors hover:bg-black hover:text-white"
                >
                  <LogOut size={11} /> 로그아웃
                </button>
              </div>
            )}
          </div>

          {authMode === "supabase" && user && (
            <form onSubmit={e => void handleSaveProfile(e)} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">DISPLAY NAME</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={e => setProfileName(e.target.value)}
                  maxLength={40}
                  placeholder="표시 이름 입력"
                  className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile || !profileName.trim()}
                className="bg-black px-4 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
              >
                {savingProfile ? "SAVING…" : "프로필 저장"}
              </button>
            </form>
          )}

          {profileMsg && (
            <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 text-xs text-black">
              {profileMsg}
            </div>
          )}
        </div>
      </section>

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

      {/* 02 Theme & Accent */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">02 — POINT COLOR</div>
          <p className="mt-1 text-xs text-[#757575]">
            워크스페이스 전반의 포인트 색상을 선택합니다. 기본값은 블랙 앤 화이트입니다.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:col-span-8">
          {ACCENT_PRESETS.map(preset => {
            const active = activeAccentId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectAccent(preset.id)}
                className={`group flex flex-col justify-between border p-3 text-left transition-colors ${
                  active ? "border-black bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white hover:border-black"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className="inline-flex h-6 w-6 items-center justify-center border border-black/15"
                    style={{ backgroundColor: preset.hex, color: preset.fg }}
                  >
                    {active && <Check size={13} strokeWidth={2.5} />}
                  </span>
                  <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">{preset.hex}</span>
                </div>
                <div className="mt-3">
                  <div className="text-xs font-semibold text-black">{preset.name}</div>
                  <div className="mt-0.5 font-mono-tabular text-[10px] text-[#757575]">{preset.label}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 03 Autonomy */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">03 — AI PERMISSION</div>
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
                  active ? "border-accent bg-[#FAFAFA]" : "border-[#E8E8E8] hover:border-black"
                }`}
              >
                <div className={`text-xs font-semibold ${active ? "text-accent" : "text-black"}`}>
                  {opt.title}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#757575]">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 04 AI Persona */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">04 — AI PERSONA</div>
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

      {/* 05 Kakao PC Bridge */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">05 — KAKAO BRIDGE</div>
          <p className="mt-1 text-xs text-[#757575]">PC 데스크톱 자동 발송기 페어링 및 모드 선택</p>
        </div>
        <div className="space-y-4 lg:col-span-8">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => updateSettingsDirect({ kakaoBridgeMode: "queue_pull" })}
              className={`border p-4 text-left ${
                state.settings.kakaoBridgeMode === "queue_pull"
                  ? "border-accent bg-[#FAFAFA]"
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
                  ? "border-accent bg-[#FAFAFA]"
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
                className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] text-white hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                <RefreshCw size={11} className={checkingBridge ? "animate-spin" : ""} /> PING
              </button>
            </div>
          </div>

          {bridgeStatusMsg && (
            <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 text-xs text-black">
              {bridgeStatusMsg}
            </div>
          )}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={resetDemoData}
          className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-accent"
        >
          <RotateCcw size={12} /> RESET DEMO DATA
        </button>
      </div>
    </div>
  );
}
