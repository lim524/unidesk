"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import {
  Building2,
  Camera,
  Check,
  Copy,
  CreditCard,
  Download,
  KeyRound,
  LockKeyhole,
  LogOut,
  MessageSquare,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { downloadKakaoBridgeBundle } from "@/domains/kakao/download-bridge";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_ID,
  applyAccentPreset,
  type AccentPresetId,
} from "@/core/theme/accent-presets";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import { BillingPanel } from "@/components/billing/BillingPanel";

type SettingsTabId = "billing" | "profile" | "academy" | "theme" | "ai" | "kakao";

const SETTINGS_TABS: Array<{
  id: SettingsTabId;
  no: string;
  label: string;
  eng: string;
  desc: string;
}> = [
  {
    id: "billing",
    no: "01",
    label: "결제 · 포인트",
    eng: "BILLING & POINTS",
    desc: "구독 플랜 및 AI 포인트 계좌이체 충전, 세금계산서 신청, 실시간 포인트 사용 원장",
  },
  {
    id: "profile",
    no: "02",
    label: "계정 · 프로필",
    eng: "PROFILE & SECURITY",
    desc: "로그인 계정 프로필, 서버 JWT 인증 및 AI 포인트 보호 상태",
  },
  {
    id: "academy",
    no: "03",
    label: "학원 정보",
    eng: "ACADEMY",
    desc: "리포트·안내문·명절 카드에 자동 바인딩되는 학원 정보",
  },
  {
    id: "theme",
    no: "04",
    label: "포인트 컬러",
    eng: "POINT COLOR",
    desc: "워크스페이스 전반의 포인트 색상을 선택합니다. 기본값은 블랙 앤 화이트입니다.",
  },
  {
    id: "ai",
    no: "05",
    label: "AI 권한 · 페르소나",
    eng: "AI PERMISSION & PERSONA",
    desc: "AI 작업 승인 수준과 학원 톤앤매너·응답 스타일을 설정합니다.",
  },
  {
    id: "kakao",
    no: "06",
    label: "카카오톡 PC 앱",
    eng: "KAKAO PC APP",
    desc: "Windows 카카오톡 PC 자동 발송 앱 다운로드 및 연결 상태 확인",
  },
];

function resolveTabFromHash(hash: string): SettingsTabId | null {
  const clean = hash.replace(/^#/, "").toLowerCase();
  if (clean === "billing") return "billing";
  if (clean === "profile") return "profile";
  if (clean === "academy") return "academy";
  if (clean === "theme") return "theme";
  if (clean === "ai") return "ai";
  if (clean === "kakao" || clean === "kakao-bridge") return "kakao";
  return null;
}

export default function SettingsPage() {
  const { authMode, user, profile, workspace, serverPoints, updateProfile, signOut } = useAuth();
  const {
    state,
    cloudSync,
    regenerateDeviceToken,
    updateSettingsDirect,
    commitAllPendingActions,
    resetDemoData,
  } = useUnidesk();
  const [activeTab, setActiveTab] = useState<SettingsTabId>("billing");
  const pendingApprovalCount = state.actionLogs.filter(l => l.status === "pending_approval").length;
  const alwaysApproveOn = Boolean(state.settings.alwaysApproveActions);
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState("");
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [downloadingBridge, setDownloadingBridge] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [profileName, setProfileName] = useState(profile?.displayName || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");

  useEffect(() => {
    const syncHash = () => {
      const matched = resolveTabFromHash(window.location.hash);
      if (matched) setActiveTab(matched);
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  function handleSelectTab(tabId: SettingsTabId) {
    setActiveTab(tabId);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${tabId}`);
    }
  }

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
        bridgeOnline?: boolean;
        localBridgeAlive?: boolean;
        deviceToken?: string | null;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setBridgeStatusMsg(data.error || `권한 확인 실패 (HTTP ${res.status})`);
        return;
      }
      updateSettingsDirect({
        kakaoBridgeConnected: Boolean(data.bridgeOnline || data.localBridgeAlive),
        ...(data.deviceToken ? { kakaoDeviceToken: data.deviceToken } : {}),
      });
      setBridgeStatusMsg(data.message || "브리지 상태 확인 완료");
    } catch {
      setBridgeStatusMsg("브리지 상태 확인 실패");
    } finally {
      setCheckingBridge(false);
    }
  }

  async function handleDownloadBridge() {
    setDownloadingBridge(true);
    setBridgeStatusMsg("");
    const res = await downloadKakaoBridgeBundle({
      deviceToken: state.settings.kakaoDeviceToken,
      academyName: state.settings.academyName,
    });
    setDownloadingBridge(false);
    setBridgeStatusMsg(
      res.ok
        ? "unidesk-kakao-bridge-win.zip 다운로드 완료! 압축을 풀고 'UNIDESK_카톡발송기_실행.bat'를 실행하세요. (개인 토큰이 config.json에 자동 입력되어 있습니다)"
        : res.error || "다운로드에 실패했습니다."
    );
  }

  async function handleRotateToken() {
    if (!confirm("디바이스 페어링 토큰을 재발급하면 기존 PC 발송 앱의 토큰도 새로 입력하거나 앱을 다시 다운로드해야 합니다. 계속할까요?")) {
      return;
    }
    setRotatingToken(true);
    const nextToken = await regenerateDeviceToken();
    setRotatingToken(false);
    setBridgeStatusMsg(
      nextToken ? "새 디바이스 토큰이 발급되었습니다. PC 앱에 반영하거나 앱을 다시 다운로드해 주세요." : "토큰 재발급에 실패했습니다."
    );
  }

  function handleCopyToken() {
    navigator.clipboard?.writeText(state.settings.kakaoDeviceToken).catch(() => {});
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  }

  const activeMeta = SETTINGS_TABS.find(t => t.id === activeTab) ?? SETTINGS_TABS[0];
  const pointsBalance = serverPoints?.balance ?? state.settings.aiPointsBalance;

  function renderTabIcon(id: SettingsTabId) {
    switch (id) {
      case "billing":
        return <CreditCard size={13} />;
      case "profile":
        return <User size={13} />;
      case "academy":
        return <Building2 size={13} />;
      case "theme":
        return <Palette size={13} />;
      case "ai":
        return <Sparkles size={13} />;
      case "kakao":
        return <MessageSquare size={13} />;
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E8E8E8] pb-5">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
          <span className="inline-block h-1.5 w-1.5 bg-accent" />
          09 — <ScrambleText text="SETTINGS" />
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
          학원 설정 · 포인트 충전 · AI 권한 · 카카오톡 발송
        </h1>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-12">
        {/* Left Navigation Button Rail */}
        <aside className="lg:sticky lg:top-6 lg:col-span-3">
          <nav
            aria-label="설정 메뉴"
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1"
          >
            {SETTINGS_TABS.map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`flex w-full items-center justify-between gap-2 border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? "border-black bg-black text-white"
                      : "border-[#E8E8E8] bg-white text-[#444444] hover:border-black hover:text-black"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`shrink-0 ${
                        active ? "text-white" : "text-[#8C8C8C]"
                      }`}
                    >
                      {renderTabIcon(tab.id)}
                    </span>
                    <span className="truncate text-xs font-semibold">{tab.label}</span>
                  </span>

                  <span className="shrink-0 font-mono-tabular text-[10px]">
                    {tab.id === "billing" ? (
                      <span className={active ? "text-white/80" : "text-[#8C8C8C]"}>
                        {pointsBalance.toLocaleString()}P
                      </span>
                    ) : tab.id === "ai" && pendingApprovalCount > 0 ? (
                      <span
                        className={`px-1.5 py-0.5 text-[9px] font-semibold ${
                          active ? "bg-white text-black" : "bg-accent text-accent-fg"
                        }`}
                      >
                        대기 {pendingApprovalCount}
                      </span>
                    ) : tab.id === "kakao" ? (
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          cloudSync.bridgeOnline
                            ? "bg-[#22C55E]"
                            : active
                              ? "bg-white/40"
                              : "bg-[#CCCCCC]"
                        }`}
                        title={cloudSync.bridgeOnline ? "PC 발송 앱 ONLINE" : "PC 발송 앱 OFFLINE"}
                      />
                    ) : (
                      <span className={active ? "text-white/60" : "text-[#B5B5B5]"}>
                        {tab.no}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="mt-5 hidden border-t border-[#E8E8E8] pt-4 lg:block">
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#8C8C8C] transition-colors hover:text-accent"
            >
              <RotateCcw size={12} /> RESET DEMO DATA
            </button>
          </div>
        </aside>

        {/* Right Active Section Stage */}
        <div className="min-w-0 space-y-6 lg:col-span-9">
          <div className="border-b border-[#E8E8E8] pb-4">
            <div className="font-mono-tabular text-[11px] font-semibold text-[#757575]">
              {activeMeta.no} — {activeMeta.eng}
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-black">
              {activeMeta.label}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#757575]">{activeMeta.desc}</p>
          </div>

          {/* 01 Billing & Points */}
          {activeTab === "billing" && (
            <section id="billing">
              <BillingPanel />
            </section>
          )}

          {/* 02 Account, Profile & Security */}
          {activeTab === "profile" && (
            <section id="profile" className="space-y-4">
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
                      {user?.email || "로컬 개발 모드"}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono-tabular text-[10px] text-[#A9A9A9]">
                      <span className="inline-flex items-center gap-1 text-black">
                        <LockKeyhole size={11} className="text-accent" />
                        {authMode === "supabase" ? "JWT GUARD ACTIVE" : "LOCAL DEV"}
                      </span>
                      {workspace && <span>· {workspace.name} ({workspace.role})</span>}
                      <span>· 잔액 {pointsBalance.toLocaleString()}P</span>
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
            </section>
          )}

          {/* 03 Academy */}
          {activeTab === "academy" && (
            <section id="academy" className="grid gap-5 sm:grid-cols-3">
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
            </section>
          )}

          {/* 04 Theme & Accent */}
          {activeTab === "theme" && (
            <section id="theme" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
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
            </section>
          )}

          {/* 05 AI Permission & Persona */}
          {activeTab === "ai" && (
            <section id="ai" className="space-y-8">
              <div className="space-y-4">
                <div className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
                  AI PERMISSION · 승인 게이트
                </div>

                {/* Always Approve Toggle Bar */}
                <div
                  className={`flex flex-col justify-between gap-4 border p-4 transition-colors sm:flex-row sm:items-center ${
                    alwaysApproveOn ? "border-black bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-black">
                        항상 승인 (모든 AI 작업 자동 승인)
                      </span>
                      <span
                        className={`px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          alwaysApproveOn ? "bg-black text-white" : "bg-[#F2F2F2] text-[#757575]"
                        }`}
                      >
                        {alwaysApproveOn ? "ON" : "OFF"}
                      </span>
                    </div>
                    <p className="mt-1 break-keep text-[11px] leading-relaxed text-[#757575]">
                      켜두면 일괄 편집·삭제·발송 준비를 포함한 모든 AI 요청을 승인 카드 확인 없이 즉시 자동 반영합니다. (실행 후 UNDO로 되돌리기 가능)
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {pendingApprovalCount > 0 && (
                      <button
                        type="button"
                        onClick={() => commitAllPendingActions()}
                        className="whitespace-nowrap border border-black bg-white px-3 py-2 text-[11px] font-semibold text-black transition-colors hover:bg-black hover:text-white"
                      >
                        대기 {pendingApprovalCount}건 모두 승인
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={alwaysApproveOn}
                      onClick={() =>
                        updateSettingsDirect({ alwaysApproveActions: !alwaysApproveOn })
                      }
                      className={`inline-flex items-center gap-2 whitespace-nowrap border px-4 py-2 font-mono-tabular text-xs font-semibold transition-colors ${
                        alwaysApproveOn
                          ? "border-black bg-black text-white hover:bg-[#333333]"
                          : "border-[#CCCCCC] bg-white text-black hover:border-black"
                      }`}
                    >
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          alwaysApproveOn ? "bg-[#22C55E]" : "bg-[#CCCCCC]"
                        }`}
                      />
                      {alwaysApproveOn ? "항상 승인 켜짐" : "항상 승인 켜기"}
                    </button>
                  </div>
                </div>

                {/* 3-Tier Autonomy Modes */}
                <div className={`grid gap-3 transition-opacity sm:grid-cols-3 ${alwaysApproveOn ? "opacity-55" : ""}`}>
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
                        onClick={() =>
                          updateSettingsDirect({
                            autonomyMode: opt.id,
                            alwaysApproveActions: false,
                          })
                        }
                        className={`border p-4 text-left transition-colors ${
                          active && !alwaysApproveOn
                            ? "border-accent bg-[#FAFAFA]"
                            : "border-[#E8E8E8] hover:border-black"
                        }`}
                      >
                        <div
                          className={`text-xs font-semibold ${
                            active && !alwaysApproveOn ? "text-accent" : "text-black"
                          }`}
                        >
                          {opt.title}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#757575]">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
                {alwaysApproveOn && (
                  <p className="text-[11px] text-[#757575]">
                    현재 <strong>항상 승인</strong>이 활성화되어 있습니다. 단계별 승인 모드로 돌아가려면 위 버튼을 끄거나 아래 모드 중 하나를 클릭하세요.
                  </p>
                )}
              </div>

              {/* AI Persona */}
              <div className="space-y-2 border-t border-[#E8E8E8] pt-6">
                <label className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
                  AI PERSONA PROMPT · 학원 톤앤매너
                </label>
                <textarea
                  rows={4}
                  value={state.settings.aiPersonaPrompt}
                  onChange={e => updateSettingsDirect({ aiPersonaPrompt: e.target.value })}
                  className="mt-1 w-full border border-[#E8E8E8] bg-[#FAFAFA] p-3 text-xs leading-relaxed focus:border-black focus:bg-white focus:outline-none"
                />
              </div>
            </section>
          )}

          {/* 06 Kakao PC Auto-Sender */}
          {activeTab === "kakao" && (
            <section id="kakao-bridge" className="space-y-4">
              {/* Desktop Bridge Status + Download Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px]">
                    <span
                      className={`inline-block h-2 w-2 ${
                        cloudSync.bridgeOnline ? "bg-[#16A34A]" : "bg-[#A9A9A9]"
                      }`}
                    />
                    <strong className="text-black">PC 발송 앱:</strong>{" "}
                    <span className={cloudSync.bridgeOnline ? "font-semibold text-[#16A34A]" : "text-[#757575]"}>
                      {cloudSync.bridgeOnline
                        ? `ONLINE (${cloudSync.bridgeHostname || "Windows PC"}${cloudSync.bridgeVersion ? ` · v${cloudSync.bridgeVersion}` : ""})`
                        : "OFFLINE"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCheckBridge}
                    disabled={checkingBridge}
                    className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2.5 py-1 font-mono-tabular text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black disabled:opacity-40"
                  >
                    <RefreshCw size={10} className={checkingBridge ? "animate-spin" : ""} /> 연결 확인
                  </button>
                </div>

                <button
                  type="button"
                  disabled={downloadingBridge}
                  onClick={() => void handleDownloadBridge()}
                  className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                >
                  <Download size={12} />
                  {downloadingBridge ? "PACKAGING…" : "Windows 카톡 발송 앱 다운로드 (.zip)"}
                </button>
              </div>

              <ol className="space-y-1 text-[11px] leading-relaxed text-[#757575]">
                <li>1. 위 <strong className="text-black">Windows 카톡 발송 앱 다운로드 (.zip)</strong> 클릭 후 압축을 풀어주세요.</li>
                <li>2. Windows PC에서 <strong className="text-black">카카오톡 PC</strong>를 로그인해 둔 상태로 <code className="font-mono-tabular text-black">UNIDESK_카톡발송기_실행.bat</code>를 실행하세요.</li>
                <li>3. 앱이 자동으로 연결되면 Studio의 <strong className="text-black">03 카톡 큐</strong>에서 발송 확정 시 순차 자동 전송되고 상태가 실시간 <code className="font-mono-tabular text-black">SENT</code>로 바뀝니다.</li>
              </ol>

              <details className="border border-[#E8E8E8] bg-white px-4 py-2.5 text-xs">
                <summary className="cursor-pointer select-none font-mono-tabular text-[10px] text-[#757575] hover:text-black">
                  고급 설정 · 연결 토큰 관리
                </summary>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-3">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                      DEVICE PAIRING TOKEN (다운로드 ZIP에 자동 포함)
                    </div>
                    <div className="mt-0.5 truncate font-mono-tabular text-black">
                      {state.settings.kakaoDeviceToken}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyToken}
                      className="inline-flex items-center gap-1 border border-black bg-white px-3 py-1.5 font-mono-tabular text-[10px] hover:bg-black hover:text-white"
                    >
                      <Copy size={11} /> {copiedToken ? "COPIED" : "COPY"}
                    </button>
                    <button
                      type="button"
                      disabled={rotatingToken}
                      onClick={() => void handleRotateToken()}
                      className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-3 py-1.5 font-mono-tabular text-[10px] text-[#555555] hover:border-black hover:text-black disabled:opacity-40"
                    >
                      <KeyRound size={11} /> {rotatingToken ? "…" : "재발급"}
                    </button>
                  </div>
                </div>
              </details>

              {bridgeStatusMsg && (
                <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 text-xs text-black">
                  {bridgeStatusMsg}
                </div>
              )}
            </section>
          )}

          <div className="flex justify-end border-t border-[#E8E8E8] pt-4 lg:hidden">
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-accent"
            >
              <RotateCcw size={12} /> RESET DEMO DATA
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
