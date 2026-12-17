"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { downloadKakaoBridgeBundle } from "@/domains/kakao/download-bridge";
import {
  ACADEMY_PRESETS,
  BUILT_IN_BLOCK_MAP,
  getDefaultBlockConfig,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import type { AcademyPresetId, BuiltInBlockId, CustomAcademyBlock } from "@/core/types";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_ID,
  applyAccentPreset,
  type AccentPresetId,
} from "@/core/theme/accent-presets";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

export default function SettingsPage() {
  const { authMode, user, profile, workspace, serverPoints, updateProfile, signOut } = useAuth();
  const { state, cloudSync, regenerateDeviceToken, updateSettingsDirect, resetDemoData } = useUnidesk();
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState("");
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [downloadingBridge, setDownloadingBridge] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [profileName, setProfileName] = useState(profile?.displayName || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [newBlockLabel, setNewBlockLabel] = useState("");
  const [newBlockType, setNewBlockType] = useState<CustomAcademyBlock["type"]>("text");
  const [newBlockUnit, setNewBlockUnit] = useState("");

  const blockConfig = normalizeBlockConfig(state.settings.blockConfig);

  function applyPreset(presetId: Exclude<AcademyPresetId, "custom">) {
    const next = getDefaultBlockConfig(presetId);
    updateSettingsDirect({
      blockConfig: {
        ...next,
        customBlocks: blockConfig.customBlocks,
      },
    });
  }

  function toggleBuiltInEnabled(id: BuiltInBlockId) {
    const nextBlocks = blockConfig.blocks.map(b => {
      if (b.id !== id) return b;
      const nextEnabled = !b.enabled;
      return {
        ...b,
        enabled: nextEnabled,
        showInReport: nextEnabled ? true : false,
      };
    });
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        blocks: nextBlocks,
      },
    });
  }

  function toggleBuiltInReport(id: BuiltInBlockId) {
    const nextBlocks = blockConfig.blocks.map(b =>
      b.id === id && b.enabled ? { ...b, showInReport: !b.showInReport } : b
    );
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        blocks: nextBlocks,
      },
    });
  }

  function moveBuiltInBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= blockConfig.blocks.length) return;
    const nextBlocks = [...blockConfig.blocks];
    const [moved] = nextBlocks.splice(index, 1);
    nextBlocks.splice(target, 0, moved);
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        blocks: nextBlocks,
      },
    });
  }

  function handleAddCustomBlock(e: React.FormEvent) {
    e.preventDefault();
    const label = newBlockLabel.trim();
    if (!label || blockConfig.customBlocks.length >= 3) return;
    const item: CustomAcademyBlock = {
      id: `cb-${crypto.randomUUID().slice(0, 6)}`,
      label,
      type: newBlockType,
      unit: newBlockType === "number" ? newBlockUnit.trim() || undefined : undefined,
      enabled: true,
      showInReport: true,
    };
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: [...blockConfig.customBlocks, item],
      },
    });
    setNewBlockLabel("");
    setNewBlockUnit("");
    setNewBlockType("text");
  }

  function toggleCustomBlockField(id: string, field: "enabled" | "showInReport") {
    const nextCustom = blockConfig.customBlocks.map(c => {
      if (c.id !== id) return c;
      if (field === "enabled") {
        const nextEnabled = !c.enabled;
        return { ...c, enabled: nextEnabled, showInReport: nextEnabled ? true : false };
      }
      return c.enabled ? { ...c, showInReport: !c.showInReport } : c;
    });
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: nextCustom,
      },
    });
  }

  function deleteCustomBlock(id: string) {
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: blockConfig.customBlocks.filter(c => c.id !== id),
      },
    });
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

      {/* 01.5 Academy Learning Blocks & Presets */}
      <section id="blocks" className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">
            02 — LEARNING BLOCKS
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#757575]">
            우리 학원에서 사용하는 관리 항목만 선택하세요. 학생 시트 · Today Desk · 학습 리포트 · AI 코파일럿에
            자동 반영됩니다.
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-[#A9A9A9]">
            블록을 꺼도 기존 입력 기록은 삭제되지 않고 숨김 처리됩니다. &apos;보고서&apos; 스위치를 끄면 내부
            기록용으로만 쓰고 학부모 리포트에서는 제외됩니다.
          </p>
        </div>

        <div className="space-y-6 lg:col-span-8">
          {/* Presets */}
          <div>
            <div className="mb-2.5 flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>ACADEMY PRESETS (원클릭 프리셋)</span>
              {blockConfig.presetId === "custom" && (
                <span className="font-semibold text-accent">CUSTOMIZED</span>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ACADEMY_PRESETS.map(preset => {
                const active = blockConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`border p-3.5 text-left transition-colors ${
                      active ? "border-accent bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white hover:border-black"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[9px] text-[#A9A9A9]">{preset.badge}</span>
                      {active && (
                        <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-accent-fg">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-black">{preset.name}</div>
                    <p className="mt-0.5 text-[11px] text-[#757575]">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Standard Blocks Toggle + Reorder */}
          <div>
            <div className="mb-2 flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>STANDARD BLOCKS (순서 · 사용 · 보고서 노출)</span>
              <span>
                {blockConfig.blocks.filter(b => b.enabled).length} / {blockConfig.blocks.length} ON
              </span>
            </div>
            <div className="divide-y divide-[#E8E8E8] border-y border-[#E8E8E8]">
              {blockConfig.blocks.map((entry, idx) => {
                const meta = BUILT_IN_BLOCK_MAP[entry.id];
                return (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 text-xs transition-opacity ${
                      entry.enabled ? "opacity-100" : "opacity-55"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex flex-col gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveBuiltInBlock(idx, -1)}
                          aria-label="위로 이동"
                          className="text-[#A9A9A9] hover:text-black disabled:opacity-25"
                        >
                          <ArrowUp size={10} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blockConfig.blocks.length - 1}
                          onClick={() => moveBuiltInBlock(idx, 1)}
                          aria-label="아래로 이동"
                          className="text-[#A9A9A9] hover:text-black disabled:opacity-25"
                        >
                          <ArrowDown size={10} />
                        </button>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-black">{meta.label}</span>
                          <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                            {meta.reportSectionLabel}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-[#757575]">{meta.description}</div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleBuiltInEnabled(entry.id)}
                        className={`border px-2.5 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                          entry.enabled
                            ? "border-accent bg-accent text-accent-fg"
                            : "border-[#D1D1D1] bg-white text-[#757575] hover:border-black hover:text-black"
                        }`}
                      >
                        {entry.enabled ? "사용 ON" : "사용 OFF"}
                      </button>
                      <button
                        type="button"
                        disabled={!entry.enabled}
                        onClick={() => toggleBuiltInReport(entry.id)}
                        title="학부모 학습 리포트 노출 여부"
                        className={`inline-flex items-center gap-1 border px-2.5 py-1 font-mono-tabular text-[10px] transition-colors disabled:opacity-30 ${
                          entry.enabled && entry.showInReport
                            ? "border-black bg-white text-black"
                            : "border-[#E8E8E8] bg-[#FAFAFA] text-[#A9A9A9]"
                        }`}
                      >
                        {entry.enabled && entry.showInReport ? <Eye size={10} /> : <EyeOff size={10} />}
                        {entry.enabled && entry.showInReport ? "보고서 노출" : "내부 전용"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Custom Blocks (up to 3) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>CUSTOM BLOCKS (학원 고유 항목 · 최대 3개)</span>
              <span>{blockConfig.customBlocks.length} / 3</span>
            </div>

            {blockConfig.customBlocks.length > 0 && (
              <div className="divide-y divide-[#E8E8E8] border-y border-[#E8E8E8]">
                {blockConfig.customBlocks.map(cb => (
                  <div
                    key={cb.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs ${
                      cb.enabled ? "" : "opacity-55"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-black">{cb.label}</span>
                      <span className="border border-[#E8E8E8] px-1.5 py-0.5 font-mono-tabular text-[9px] text-[#757575]">
                        {cb.type === "check" ? "체크" : cb.type === "number" ? `숫자${cb.unit ? `(${cb.unit})` : ""}` : "텍스트"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCustomBlockField(cb.id, "enabled")}
                        className={`border px-2.5 py-1 font-mono-tabular text-[10px] ${
                          cb.enabled
                            ? "border-accent bg-accent text-accent-fg"
                            : "border-[#D1D1D1] text-[#757575]"
                        }`}
                      >
                        {cb.enabled ? "사용 ON" : "사용 OFF"}
                      </button>
                      <button
                        type="button"
                        disabled={!cb.enabled}
                        onClick={() => toggleCustomBlockField(cb.id, "showInReport")}
                        className={`inline-flex items-center gap-1 border px-2 py-1 font-mono-tabular text-[10px] disabled:opacity-30 ${
                          cb.enabled && cb.showInReport
                            ? "border-black text-black"
                            : "border-[#E8E8E8] text-[#A9A9A9]"
                        }`}
                      >
                        {cb.enabled && cb.showInReport ? <Eye size={10} /> : <EyeOff size={10} />}
                        {cb.enabled && cb.showInReport ? "보고서" : "내부"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomBlock(cb.id)}
                        aria-label="커스텀 블록 삭제"
                        className="p-1 text-[#A9A9A9] hover:text-[#B91C1C]"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {blockConfig.customBlocks.length < 3 && (
              <form
                onSubmit={handleAddCustomBlock}
                className="flex flex-wrap items-center gap-3 border-b border-[#D1D1D1] pb-2 focus-within:border-black"
              >
                <input
                  type="text"
                  value={newBlockLabel}
                  onChange={e => setNewBlockLabel(e.target.value)}
                  maxLength={24}
                  placeholder="새 항목명 (예: 자습 시간, 복습 영상, 모의고사 등급)"
                  className="min-w-[180px] flex-1 bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
                />
                <select
                  value={newBlockType}
                  onChange={e => setNewBlockType(e.target.value as CustomAcademyBlock["type"])}
                  className="border border-[#E8E8E8] bg-white px-2 py-1 text-[11px] text-black focus:border-black focus:outline-none"
                >
                  <option value="text">텍스트</option>
                  <option value="number">숫자</option>
                  <option value="check">체크(O/X)</option>
                </select>
                {newBlockType === "number" && (
                  <input
                    type="text"
                    value={newBlockUnit}
                    onChange={e => setNewBlockUnit(e.target.value)}
                    maxLength={8}
                    placeholder="단위 (예: 시간)"
                    className="w-24 border-b border-[#D1D1D1] bg-transparent py-1 text-[11px] focus:border-black focus:outline-none"
                  />
                )}
                <button
                  type="submit"
                  disabled={!newBlockLabel.trim()}
                  className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
                >
                  <Plus size={11} /> ADD
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* 03 Theme & Accent */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">03 — POINT COLOR</div>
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

      {/* 04 Autonomy */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">04 — AI PERMISSION</div>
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

      {/* 05 AI Persona */}
      <section className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">05 — AI PERSONA</div>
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

      {/* 06 Kakao PC Bridge */}
      <section id="kakao-bridge" className="grid gap-6 border-b border-[#E8E8E8] pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-mono-tabular text-[11px] font-semibold text-black">06 — KAKAO BRIDGE &amp; CLOUD</div>
          <p className="mt-1 text-xs leading-relaxed text-[#757575]">
            Supabase 클라우드 동기화 상태와 Windows 카카오톡 PC 자동 발송 앱 다운로드·페어링
          </p>
        </div>
        <div className="space-y-4 lg:col-span-8">
          {/* Live Cloud Sync + Desktop Bridge Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px]">
                <Cloud size={12} className="text-accent" />
                <strong className="text-black">SUPABASE SYNC:</strong>{" "}
                <span className="text-[#555555]">
                  {cloudSync.status === "synced"
                    ? "연결됨 (자동 저장)"
                    : cloudSync.status === "saving"
                      ? "저장 중…"
                      : cloudSync.status === "loading"
                        ? "불러오는 중…"
                        : cloudSync.status === "migration_needed"
                          ? "SQL 마이그레이션 필요"
                          : cloudSync.status === "local"
                            ? "로컬 모드"
                            : "연결 오류"}
                </span>
              </span>
              <span className="h-3 w-px bg-[#D1D1D1]" />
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

          {cloudSync.status === "migration_needed" && (
            <div className="border-l-2 border-accent bg-[#FAFAFA] px-4 py-3 text-xs leading-relaxed text-[#333333]">
              <strong className="text-black">Supabase SQL 1회 실행 안내:</strong> Supabase 대시보드 →{" "}
              <code className="bg-white px-1 font-mono-tabular text-[11px]">SQL Editor</code>에서{" "}
              <code className="bg-white px-1 font-mono-tabular text-[11px]">
                supabase/migrations/202612170002_unidesk_cloud_sync_and_kakao.sql
              </code>{" "}
              파일 내용을 실행한 뒤 새로고침하면 클라우드 동기화와 카톡 자동 발송 큐가 즉시 활성화됩니다.
            </div>
          )}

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
              <div className="text-xs font-semibold text-black">Supabase 발송 큐 Pull (권장)</div>
              <p className="mt-1 text-[11px] text-[#757575]">
                클라우드 배포 환경에서도 Windows PC 앱이 승인된 잡을 자동 수거해 발송
              </p>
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
              <p className="mt-1 text-[11px] text-[#757575]">로컬 개발 환경에서 PC 앱 포트로 직접 전송</p>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-black bg-[#FAFAFA] px-4 py-3 text-xs">
            <div className="min-w-0">
              <div className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                DEVICE PAIRING TOKEN (다운로드 ZIP의 config.json에 자동 포함됨)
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

          <ol className="space-y-1 text-[11px] leading-relaxed text-[#757575]">
            <li>1. 위 <strong className="text-black">Windows 카톡 발송 앱 다운로드 (.zip)</strong> 클릭 후 압축을 풀어주세요.</li>
            <li>2. Windows PC에서 <strong className="text-black">카카오톡 PC</strong>를 로그인해 둔 상태로 <code className="font-mono-tabular text-black">UNIDESK_카톡발송기_실행.bat</code>를 실행하세요.</li>
            <li>3. 앱이 자동으로 연결되면 Studio의 <strong className="text-black">03 카톡 큐</strong>에서 발송 확정 시 순차 자동 전송되고 상태가 실시간 <code className="font-mono-tabular text-black">SENT</code>로 바뀝니다.</li>
          </ol>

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
