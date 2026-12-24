"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type { PaymentRequestRow } from "@/domains/billing/plans";

const STATUS_LABELS: Record<PaymentRequestRow["status"], string> = {
  pending: "입금 대기",
  notified: "입금 완료 알림",
  approved: "승인 완료",
  rejected: "반려됨",
  canceled: "취소됨",
};

export default function AdminPaymentsPage() {
  const [requests, setRequests] = useState<PaymentRequestRow[]>([]);
  const [filter, setFilter] = useState<"all" | "pending" | "notified" | "approved" | "rejected">("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [overridePoints, setOverridePoints] = useState<Record<string, string>>({});
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const [adminEmail, setAdminEmail] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await authFetch(`/api/admin/payments?status=${filter}`);
      const data = (await res.json().catch(() => ({}))) as {
        requests?: PaymentRequestRow[];
        adminEmail?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || `불러오기 실패 (HTTP ${res.status})`);
        setRequests([]);
        return;
      }
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      if (data.adminEmail) setAdminEmail(data.adminEmail);
    } catch {
      setErrorMsg("관리자 결제 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const summary = useMemo(() => {
    const awaiting = requests.filter(r => r.status === "pending" || r.status === "notified");
    const approved = requests.filter(r => r.status === "approved");
    return {
      awaitingCount: awaiting.length,
      awaitingAmount: awaiting.reduce((s, r) => s + r.amount_krw, 0),
      approvedCount: approved.length,
      approvedAmount: approved.reduce((s, r) => s + r.amount_krw, 0),
    };
  }, [requests]);

  async function handleDecision(row: PaymentRequestRow, decision: "approve" | "reject") {
    setBusyId(row.id);
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const customPtsRaw = overridePoints[row.id];
      const parsedPts =
        customPtsRaw && customPtsRaw.trim() !== "" ? Math.max(0, Number(customPtsRaw)) : undefined;

      const res = await authFetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: row.id,
          decision,
          adminNote: adminNotes[row.id] || "",
          overridePoints: Number.isFinite(parsedPts) ? parsedPts : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: { points_granted?: number; balance?: number };
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || `처리에 실패했습니다 (HTTP ${res.status})`);
        return;
      }
      setNoticeMsg(
        decision === "approve"
          ? `${row.depositor_name}님 입금 승인 완료 (+${data.result?.points_granted ?? row.points_granted}P 지급)`
          : `${row.depositor_name}님 신청을 반려했습니다.`
      );
      await loadRequests();
    } catch {
      setErrorMsg("승인 요청 중 오류가 발생했습니다.");
    } finally {
      setBusyId(null);
    }
  }

  function handleExportTaxCsv() {
    const approved = requests.filter(r => r.status === "approved");
    const header = [
      "승인일시",
      "학원명",
      "이메일",
      "상품명",
      "입금액(VAT포함)",
      "지급포인트",
      "입금자명",
      "증빙유형",
      "사업자번호",
      "상호",
      "발행이메일",
      "현금영수증번호",
    ];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = approved.map(r =>
      [
        r.approved_at || r.created_at,
        r.academy_name,
        r.owner_email,
        r.plan_name,
        r.amount_krw,
        r.points_granted,
        r.depositor_name,
        r.receipt_type,
        r.business_number,
        r.business_name,
        r.receipt_email,
        r.receipt_phone,
      ]
        .map(escape)
        .join(",")
    );
    const csv = "\uFEFF" + [header.map(escape).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unidesk_tax_receipts_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-5">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <ShieldCheck size={13} className="text-accent" />
            ADMIN CONSOLE — <ScrambleText text="BANK TRANSFER APPROVAL & TAX LEDGER" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            계좌이체 입금 승인 관리
          </h1>
          {adminEmail && (
            <p className="mt-1 text-xs text-[#757575]">관리자 계정: {adminEmail}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportTaxCsv}
            disabled={summary.approvedCount === 0}
            className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3.5 py-2 text-xs font-medium text-black hover:border-black disabled:opacity-40"
          >
            <Download size={13} /> 세금계산서용 CSV
          </button>
          <button
            type="button"
            onClick={() => void loadRequests()}
            className="inline-flex items-center gap-1.5 bg-black px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> 새로고침
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="border border-[#E8E8E8] bg-white p-5">
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">승인 대기 건수</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-black">
            {summary.awaitingCount}건
          </div>
          <div className="mt-1 text-xs text-[#757575]">
            대기 금액 {summary.awaitingAmount.toLocaleString()}원
          </div>
        </div>
        <div className="border border-[#E8E8E8] bg-white p-5">
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">승인 완료 매출</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-accent">
            {summary.approvedAmount.toLocaleString()}원
          </div>
          <div className="mt-1 text-xs text-[#757575]">총 {summary.approvedCount}건 승인됨</div>
        </div>
        <div className="border border-[#E8E8E8] bg-white p-5">
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">자동입금 웹훅 엔드포인트</div>
          <div className="mt-1.5 truncate font-mono-tabular text-xs font-semibold text-black">
            POST /api/payments/webhook
          </div>
          <div className="mt-1 text-[11px] text-[#757575]">
            페이액션 연결 시 5초 자동 승인 전환
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(
          [
            ["all", "전체"],
            ["notified", "입금 완료 알림"],
            ["pending", "입금 대기"],
            ["approved", "승인 완료"],
            ["rejected", "반려됨"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`border px-3 py-1.5 font-medium transition-colors ${
              filter === key
                ? "border-black bg-black text-white"
                : "border-[#E0E0E0] bg-white text-[#555555] hover:border-black hover:text-black"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {noticeMsg && (
        <div className="border-l-2 border-accent bg-[#FAFAFA] px-4 py-2.5 text-xs text-black">
          {noticeMsg}
        </div>
      )}
      {errorMsg && (
        <div className="border-l-2 border-red-600 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Requests Table */}
      <div className="border border-[#E8E8E8] bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-xs text-[#757575]">
            <Loader2 size={14} className="animate-spin" /> 불러오는 중…
          </div>
        ) : requests.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#757575]">
            표시할 입금 신청 내역이 없습니다.
          </div>
        ) : (
          <div className="divide-y divide-[#EFEFEF]">
            {requests.map(row => {
              const isActionable = row.status === "pending" || row.status === "notified";
              return (
                <div key={row.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                        <span
                          className={`px-2 py-0.5 font-semibold ${
                            row.status === "approved"
                              ? "bg-accent text-white"
                              : row.status === "notified"
                                ? "bg-black text-white"
                                : row.status === "pending"
                                  ? "border border-black text-black"
                                  : "bg-[#F3F4F6] text-[#757575]"
                          }`}
                        >
                          {STATUS_LABELS[row.status]}
                        </span>
                        <span className="text-[#555555]">코드 {row.deposit_code}</span>
                        <span className="text-[#8C8C8C]">{row.created_at.slice(0, 16).replace("T", " ")}</span>
                      </div>
                      <div className="mt-1.5 text-sm font-semibold text-black">
                        {row.depositor_name} · {row.amount_krw.toLocaleString()}원 →{" "}
                        <span className="text-accent">{row.points_granted.toLocaleString()}P</span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#757575]">
                        {row.plan_name} · {row.academy_name || "학원명 미입력"} ({row.owner_email})
                      </div>
                      {row.receipt_type !== "none" && (
                        <div className="mt-1 text-[11px] text-[#555555]">
                          증빙:{" "}
                          {row.receipt_type === "tax_invoice"
                            ? `세금계산서 (${row.business_number} / ${row.business_name} / ${row.receipt_email})`
                            : `현금영수증 (${row.receipt_phone})`}
                        </div>
                      )}
                      {row.admin_note && (
                        <div className="mt-1 text-[11px] text-[#757575]">메모: {row.admin_note}</div>
                      )}
                    </div>

                    {isActionable && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          placeholder={`${row.points_granted}P (변경 시)`}
                          value={overridePoints[row.id] ?? ""}
                          onChange={e =>
                            setOverridePoints(prev => ({ ...prev, [row.id]: e.target.value }))
                          }
                          className="w-28 border border-[#D4D4D4] px-2 py-1.5 font-mono-tabular text-xs focus:border-black focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="관리자 메모 (선택)"
                          value={adminNotes[row.id] ?? ""}
                          onChange={e =>
                            setAdminNotes(prev => ({ ...prev, [row.id]: e.target.value }))
                          }
                          className="w-40 border border-[#D4D4D4] px-2 py-1.5 text-xs focus:border-black focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void handleDecision(row, "approve")}
                          className="inline-flex items-center gap-1 bg-black px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                        >
                          {busyId === row.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          입금 확인 · 지급
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void handleDecision(row, "reject")}
                          className="inline-flex items-center gap-1 border border-[#D4D4D4] px-3 py-1.5 text-xs text-[#757575] hover:border-black hover:text-black disabled:opacity-40"
                        >
                          <X size={13} /> 반려
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
