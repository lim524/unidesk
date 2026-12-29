"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BellRing,
  Building2,
  Check,
  Coins,
  Copy,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { useAuth } from "@/core/auth/AuthProvider";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import {
  BILLING_PRODUCTS,
  getPublicBankInfo,
  type BillingProduct,
  type PaymentRequestRow,
  type PointLedgerRow,
} from "@/domains/billing/plans";

const RECEIPT_PROFILE_STORAGE_KEY = "unidesk:billing:receipt_profile:v1";

interface WalletSnapshot {
  balance: number;
  plan_code: string;
  plan_expires_at?: string | null;
}

const STATUS_META: Record<
  PaymentRequestRow["status"],
  { label: string; className: string }
> = {
  pending: { label: "입금 대기", className: "border-[#D97706] bg-[#FFFBEB] text-[#B45309]" },
  notified: { label: "입금 알림됨 · 확인중", className: "border-black bg-black text-white" },
  approved: { label: "승인 · 충전 완료", className: "border-[#16A34A] bg-[#F0FDF4] text-[#15803D]" },
  rejected: { label: "반려됨", className: "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]" },
  canceled: { label: "취소됨", className: "border-[#D1D1D1] bg-[#F5F5F5] text-[#757575]" },
};

const PLAN_LABELS: Record<string, string> = {
  free: "Free 체험",
  starter_monthly: "Starter 월 구독",
  pro_monthly: "Pro 월 구독",
  academy_monthly: "Academy 월 구독",
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("ko-KR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export function BillingPanel() {
  const { authMode, user, serverPoints, syncPointsBalance } = useAuth();
  const { state, updateSettingsDirect } = useUnidesk();
  const bankInfo = useMemo(() => getPublicBankInfo(), []);

  const [selectedCode, setSelectedCode] = useState<string>("pro_monthly");
  const [depositorName, setDepositorName] = useState<string>("");
  const [receiptType, setReceiptType] = useState<"none" | "tax_invoice" | "cash_receipt">("tax_invoice");
  const [businessNumber, setBusinessNumber] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [receiptEmail, setReceiptEmail] = useState("");
  const [receiptPhone, setReceiptPhone] = useState("");

  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [requests, setRequests] = useState<PaymentRequestRow[]>([]);
  const [ledger, setLedger] = useState<PointLedgerRow[]>([]);
  const [migrationNeeded, setMigrationNeeded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [notice, setNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  const selectedProduct: BillingProduct =
    BILLING_PRODUCTS.find(p => p.code === selectedCode) ?? BILLING_PRODUCTS[1];

  // Hydrate saved tax/receipt details for convenience
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECEIPT_PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          depositorName: string;
          receiptType: "none" | "tax_invoice" | "cash_receipt";
          businessNumber: string;
          businessName: string;
          receiptEmail: string;
          receiptPhone: string;
        }>;
        if (parsed.depositorName) setDepositorName(parsed.depositorName);
        if (parsed.receiptType) setReceiptType(parsed.receiptType);
        if (parsed.businessNumber) setBusinessNumber(parsed.businessNumber);
        if (parsed.businessName) setBusinessName(parsed.businessName);
        if (parsed.receiptEmail) setReceiptEmail(parsed.receiptEmail);
        if (parsed.receiptPhone) setReceiptPhone(parsed.receiptPhone);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!depositorName && state.settings.academyName) {
      setDepositorName(state.settings.academyName);
    }
    if (!businessName && state.settings.academyName) {
      setBusinessName(state.settings.academyName);
    }
    if (!receiptEmail && user?.email) {
      setReceiptEmail(user.email);
    }
  }, [state.settings.academyName, user?.email, depositorName, businessName, receiptEmail]);

  const loadBilling = useCallback(async () => {
    if (authMode !== "supabase") return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await authFetch("/api/billing/requests");
      const json = (await res.json().catch(() => ({}))) as {
        wallet?: WalletSnapshot | null;
        requests?: PaymentRequestRow[];
        ledger?: PointLedgerRow[];
        migrationNeeded?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || `결제 정보를 불러오지 못했습니다 (HTTP ${res.status})`);
        return;
      }
      setMigrationNeeded(Boolean(json.migrationNeeded));
      if (json.wallet) {
        setWallet(json.wallet);
        syncPointsBalance(json.wallet.balance);
        updateSettingsDirect({ aiPointsBalance: json.wallet.balance });
      }
      setRequests(Array.isArray(json.requests) ? json.requests : []);
      setLedger(Array.isArray(json.ledger) ? json.ledger : []);
    } catch {
      setErrorMsg("결제/포인트 서버에 연결하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [authMode, syncPointsBalance, updateSettingsDirect]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  function persistReceiptProfile() {
    try {
      localStorage.setItem(
        RECEIPT_PROFILE_STORAGE_KEY,
        JSON.stringify({
          depositorName,
          receiptType,
          businessNumber,
          businessName,
          receiptEmail,
          receiptPhone,
        })
      );
    } catch {
      // ignore
    }
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!depositorName.trim()) {
      setErrorMsg("입금자명을 입력해 주세요.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");
    setNotice("");
    persistReceiptProfile();

    try {
      const res = await authFetch("/api/billing/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: selectedProduct.code,
          academyName: state.settings.academyName,
          depositorName: depositorName.trim(),
          receiptType,
          businessNumber: businessNumber.trim(),
          businessName: businessName.trim(),
          receiptEmail: receiptEmail.trim(),
          receiptPhone: receiptPhone.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        request?: PaymentRequestRow;
        error?: string;
      };
      if (!res.ok || !json.request) {
        setErrorMsg(json.error || "충전 신청을 등록하지 못했습니다.");
        return;
      }
      setRequests(prev => [json.request!, ...prev]);
      setNotice(
        `입금 신청이 접수되었습니다. [${bankInfo.bankName} ${bankInfo.accountNumber}]로 ${selectedProduct.priceTotalKrw.toLocaleString()}원을 입금자명 '${json.request.depositor_name}'으로 이체한 뒤 아래 [입금 완료 알림] 버튼을 눌러주세요.`
      );
    } catch {
      setErrorMsg("네트워크 오류로 충전 신청에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateRequestStatus(requestId: string, status: "notified" | "canceled") {
    setUpdatingId(requestId);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await authFetch("/api/billing/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: requestId, status }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        request?: PaymentRequestRow;
        error?: string;
      };
      if (!res.ok || !json.request) {
        setErrorMsg(json.error || "상태 변경에 실패했습니다.");
        return;
      }
      setRequests(prev => prev.map(r => (r.id === requestId ? json.request! : r)));
      setNotice(
        status === "notified"
          ? "입금 완료 알림이 전송되었습니다. 입금 확인 즉시 포인트가 자동 충전됩니다."
          : "신청이 취소되었습니다."
      );
    } catch {
      setErrorMsg("상태 변경 중 오류가 발생했습니다.");
    } finally {
      setUpdatingId(null);
    }
  }

  function handleCopyAccount() {
    const text = `${bankInfo.bankName} ${bankInfo.accountNumber} (${bankInfo.accountHolder})`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedAccount(true);
    setTimeout(() => setCopiedAccount(false), 1800);
  }

  const displayBalance = wallet?.balance ?? serverPoints?.balance ?? state.settings.aiPointsBalance;
  const displayPlan = wallet?.plan_code ?? serverPoints?.plan_code ?? "free";
  const displayExpiry = wallet?.plan_expires_at ?? serverPoints?.plan_expires_at ?? null;

  const subscriptions = BILLING_PRODUCTS.filter(p => p.kind === "subscription");
  const topups = BILLING_PRODUCTS.filter(p => p.kind === "topup");

  return (
    <div className="space-y-6">
      {/* Balance + Plan Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-black bg-[#FAFAFA] p-4">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <div className="font-mono-tabular text-[10px] text-[#757575]">AI POINTS BALANCE</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <Coins size={16} className="text-accent" />
              <span className="font-mono-tabular text-2xl font-bold tracking-tight text-black">
                {displayBalance.toLocaleString()}
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-[#757575]">P</span>
            </div>
          </div>
          <div className="h-9 w-px bg-[#D9D9D9]" />
          <div>
            <div className="font-mono-tabular text-[10px] text-[#757575]">ACTIVE PLAN</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="border border-black bg-white px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-black">
                {PLAN_LABELS[displayPlan] || displayPlan}
              </span>
              {displayExpiry && (
                <span className="font-mono-tabular text-[11px] text-[#757575]">
                  만료 {displayExpiry.slice(0, 10)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadBilling()}
            disabled={loading || authMode !== "supabase"}
            className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 font-mono-tabular text-[10px] text-black hover:border-black disabled:opacity-40"
          >
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} /> 잔액 새로고침
          </button>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1 border border-black bg-white px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-black hover:bg-black hover:text-white"
          >
            <ShieldCheck size={11} /> 관리자 입금 승인 <ArrowUpRight size={11} />
          </Link>
        </div>
      </div>

      {authMode !== "supabase" && (
        <div className="border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-xs text-[#555555]">
          현재 로컬 개발 모드입니다. Supabase 환경변수를 연결하면 실서버 계좌이체 충전 신청과 포인트 원장 기록이 활성화됩니다.
        </div>
      )}

      {migrationNeeded && (
        <div className="border-l-2 border-accent bg-[#FAFAFA] px-4 py-3 text-xs leading-relaxed text-[#333333]">
          <strong className="text-black">SQL 마이그레이션 1회 실행 필요:</strong> Supabase SQL Editor에서{" "}
          <code className="bg-white px-1 font-mono-tabular text-[11px]">
            supabase/migrations/202612240001_unidesk_p0_p1_billing_and_storage.sql
          </code>{" "}
          파일을 실행하면 계좌이체 신청·승인·포인트 원장이 즉시 동작합니다.
        </div>
      )}

      {/* Bank Account Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Building2 size={16} className="shrink-0 text-black" />
          <div>
            <div className="font-mono-tabular text-[10px] text-[#757575]">
              무통장 계좌이체 입금 계좌 (VAT 10% 포함 금액 입금)
            </div>
            <div className="mt-0.5 text-xs font-semibold text-black">
              {bankInfo.bankName}{" "}
              <span className="font-mono-tabular">{bankInfo.accountNumber}</span>{" "}
              <span className="font-normal text-[#555555]">· 예금주 {bankInfo.accountHolder}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyAccount}
          className="inline-flex items-center gap-1.5 border border-black bg-white px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-black hover:bg-black hover:text-white"
        >
          {copiedAccount ? <Check size={11} /> : <Copy size={11} />}
          {copiedAccount ? "계좌 복사됨" : "계좌번호 복사"}
        </button>
      </div>

      {/* Product Selector: Subscriptions & Topups */}
      <div className="space-y-4">
        <div>
          <div className="mb-2 font-mono-tabular text-[10px] font-semibold text-[#757575]">
            월 구독 플랜 (30일 · 매월 포인트 지급)
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {subscriptions.map(prod => {
              const active = prod.code === selectedCode;
              return (
                <button
                  key={prod.code}
                  type="button"
                  onClick={() => setSelectedCode(prod.code)}
                  className={`flex flex-col justify-between border p-3.5 text-left transition-colors ${
                    active ? "border-black bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white hover:border-black"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-black">{prod.name.split(" (")[0]}</span>
                      {prod.badge && (
                        <span className="bg-black px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-white">
                          {prod.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#757575]">{prod.description}</p>
                  </div>
                  <div className="mt-3 border-t border-[#EFEFEF] pt-2">
                    <div className="font-mono-tabular text-sm font-bold text-black">
                      {prod.priceTotalKrw.toLocaleString()}원
                      <span className="ml-1 text-[10px] font-normal text-[#757575]">(VAT포함)</span>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-accent">
                      +{prod.points.toLocaleString()}P 지급
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 font-mono-tabular text-[10px] font-semibold text-[#757575]">
            AI 포인트 추가 충전팩 (유효기간 없음 · 소진 시 즉시 충전)
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {topups.map(prod => {
              const active = prod.code === selectedCode;
              return (
                <button
                  key={prod.code}
                  type="button"
                  onClick={() => setSelectedCode(prod.code)}
                  className={`flex flex-col justify-between border p-3.5 text-left transition-colors ${
                    active ? "border-black bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white hover:border-black"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-black">{prod.name}</span>
                      {prod.badge && (
                        <span className="border border-black px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-black">
                          {prod.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#757575]">{prod.description}</p>
                  </div>
                  <div className="mt-3 border-t border-[#EFEFEF] pt-2">
                    <div className="font-mono-tabular text-sm font-bold text-black">
                      {prod.priceTotalKrw.toLocaleString()}원
                      <span className="ml-1 text-[10px] font-normal text-[#757575]">(VAT포함)</span>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-accent">
                      +{prod.points.toLocaleString()}P 즉시 적립
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bank Transfer Request Form */}
      <form onSubmit={e => void handleCreateRequest(e)} className="space-y-4 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-black">
            <CreditCard size={14} />
            선택 상품: {selectedProduct.name}
          </div>
          <div className="font-mono-tabular text-xs font-bold text-black">
            입금액 {selectedProduct.priceTotalKrw.toLocaleString()}원 → +{selectedProduct.points.toLocaleString()}P
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="font-mono-tabular text-[10px] text-[#757575]">입금자명 (실제 송금자명과 동일하게)</label>
            <input
              type="text"
              required
              value={depositorName}
              onChange={e => setDepositorName(e.target.value)}
              placeholder="예: 대치수학학원 / 홍길동"
              className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
            />
          </div>

          <div>
            <label className="font-mono-tabular text-[10px] text-[#757575]">지출 증빙 유형</label>
            <div className="mt-1.5 flex gap-2">
              {[
                { id: "tax_invoice" as const, label: "세금계산서" },
                { id: "cash_receipt" as const, label: "현금영수증" },
                { id: "none" as const, label: "미발행" },
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReceiptType(opt.id)}
                  className={`border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    receiptType === opt.id
                      ? "border-black bg-black text-white"
                      : "border-[#D1D1D1] bg-white text-[#555555] hover:border-black"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {receiptType === "tax_invoice" && (
          <div className="grid gap-3 border-t border-[#E8E8E8] pt-3 sm:grid-cols-3">
            <div>
              <label className="font-mono-tabular text-[10px] text-[#757575]">사업자등록번호</label>
              <input
                type="text"
                value={businessNumber}
                onChange={e => setBusinessNumber(e.target.value)}
                placeholder="000-00-00000"
                className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
              />
            </div>
            <div>
              <label className="font-mono-tabular text-[10px] text-[#757575]">상호 (법인/학원명)</label>
              <input
                type="text"
                value={businessName}
                onChange={e => setBusinessName(e.target.value)}
                placeholder="유니데스크 수학학원"
                className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
              />
            </div>
            <div>
              <label className="font-mono-tabular text-[10px] text-[#757575]">계산서 수신 이메일</label>
              <input
                type="email"
                value={receiptEmail}
                onChange={e => setReceiptEmail(e.target.value)}
                placeholder="tax@academy.kr"
                className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
              />
            </div>
          </div>
        )}

        {receiptType === "cash_receipt" && (
          <div className="grid gap-3 border-t border-[#E8E8E8] pt-3 sm:grid-cols-2">
            <div>
              <label className="font-mono-tabular text-[10px] text-[#757575]">현금영수증 발급 번호 (휴대폰 또는 사업자번호)</label>
              <input
                type="text"
                value={receiptPhone}
                onChange={e => setReceiptPhone(e.target.value)}
                placeholder="010-0000-0000"
                className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#757575]">
            신청 후 입금자명과 금액을 정확히 송금해 주세요. 입금 확인 시 포인트가 즉시 지급됩니다.
          </p>
          <button
            type="submit"
            disabled={submitting || authMode !== "supabase"}
            className="inline-flex items-center gap-2 bg-black px-5 py-2 font-mono-tabular text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            계좌이체 충전 신청 ({selectedProduct.priceTotalKrw.toLocaleString()}원)
          </button>
        </div>
      </form>

      {notice && (
        <div className="border-l-2 border-black bg-[#FAFAFA] px-4 py-2.5 text-xs leading-relaxed text-black">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="border-l-2 border-[#DC2626] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {/* Pending & Recent Payment Requests */}
      {requests.length > 0 && (
        <div className="space-y-2">
          <div className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
            최근 입금 신청 내역 ({requests.length})
          </div>
          <div className="divide-y divide-[#ECECEC] border border-[#E8E8E8] bg-white">
            {requests.slice(0, 8).map(req => {
              const badge = STATUS_META[req.status] ?? STATUS_META.pending;
              const isActionable = req.status === "pending" || req.status === "notified";
              return (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${badge.className}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-black">{req.plan_name}</span>
                      <span className="font-mono-tabular text-[#555555]">
                        {req.amount_krw.toLocaleString()}원 · +{req.points_granted.toLocaleString()}P
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#757575]">
                      입금자명: <strong className="text-black">{req.depositor_name}</strong> · 코드 {req.deposit_code} ·{" "}
                      {formatDateTime(req.created_at)}
                      {req.admin_note ? ` · 메모: ${req.admin_note}` : ""}
                    </div>
                  </div>

                  {isActionable && (
                    <div className="flex items-center gap-1.5">
                      {req.status === "pending" && (
                        <button
                          type="button"
                          disabled={updatingId === req.id}
                          onClick={() => void handleUpdateRequestStatus(req.id, "notified")}
                          className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-semibold text-white hover:bg-[#333333] disabled:opacity-40"
                        >
                          <BellRing size={11} /> 입금 완료 알림
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingId === req.id}
                        onClick={() => void handleUpdateRequestStatus(req.id, "canceled")}
                        className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2.5 py-1.5 font-mono-tabular text-[10px] text-[#555555] hover:border-black hover:text-black disabled:opacity-40"
                      >
                        <XCircle size={11} /> 취소
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Point Ledger */}
      {ledger.length > 0 && (
        <div className="space-y-2">
          <div className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
            AI 포인트 사용 · 충전 원장 (최근 {Math.min(ledger.length, 15)}건)
          </div>
          <div className="overflow-x-auto border border-[#E8E8E8] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E8E8E8] bg-[#FAFAFA] font-mono-tabular text-[10px] text-[#757575]">
                <tr>
                  <th className="px-3 py-2 font-medium">일시</th>
                  <th className="px-3 py-2 font-medium">유형</th>
                  <th className="px-3 py-2 font-medium">내역</th>
                  <th className="px-3 py-2 text-right font-medium">변동</th>
                  <th className="px-3 py-2 text-right font-medium">잔액</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {ledger.slice(0, 15).map(row => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono-tabular text-[11px] text-[#757575]">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`inline-block px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          row.kind === "charge" || row.kind === "bonus"
                            ? "bg-[#F0FDF4] text-[#15803D]"
                            : row.kind === "refund"
                              ? "bg-[#EFF6FF] text-[#1D4ED8]"
                              : "bg-[#F5F5F5] text-[#555555]"
                        }`}
                      >
                        {row.kind === "charge"
                          ? "충전"
                          : row.kind === "refund"
                            ? "환불"
                            : row.kind === "bonus"
                              ? "보너스"
                              : "사용"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-black">
                      {row.memo || row.action}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2 text-right font-mono-tabular font-semibold ${
                        row.delta >= 0 ? "text-[#15803D]" : "text-black"
                      }`}
                    >
                      {row.delta >= 0 ? `+${row.delta.toLocaleString()}P` : `${row.delta.toLocaleString()}P`}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono-tabular text-[#555555]">
                      {row.balance_after.toLocaleString()}P
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
