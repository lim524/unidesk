import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminServerClient } from "@/core/supabase/server";

/**
 * Automated Bank-Transfer Deposit Webhook (PayAction / Popbill / Custom Bank Notifier).
 * Matches incoming deposit { depositor_name, amount } against pending/notified `unidesk_payment_requests`
 * and executes the exact same atomic `unidesk_approve_payment_request` RPC as /admin.
 */
export async function POST(req: NextRequest) {
  const configuredSecret = process.env.PAYACTION_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) {
    return NextResponse.json(
      { error: "PAYACTION_WEBHOOK_SECRET 환경변수가 설정되어 있지 않습니다." },
      { status: 503 }
    );
  }

  const headerSecret =
    req.headers.get("x-webhook-secret") ||
    req.headers.get("x-payaction-secret") ||
    req.headers.get("x-webhook-key") ||
    "";

  if (headerSecret.trim() !== configuredSecret) {
    return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // Support standard PayAction & generic bank webhook field names
  const rawDepositor = String(
    body.depositor_name || body.depositorName || body.sender || body.orderer_name || ""
  ).trim();
  const rawAmount = Number(body.amount || body.amount_krw || body.deposit_amount || 0);

  if (!rawDepositor || !Number.isFinite(rawAmount) || rawAmount <= 0) {
    return NextResponse.json(
      { error: "depositor_name과 양수 amount가 필요합니다." },
      { status: 400 }
    );
  }

  const serviceClient = createSupabaseAdminServerClient();
  if (!serviceClient) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY 미설정" }, { status: 503 });
  }

  const { data: candidates, error: fetchErr } = await serviceClient
    .from("unidesk_payment_requests")
    .select("id, depositor_name, deposit_code, amount_krw, status, created_at")
    .in("status", ["pending", "notified"])
    .eq("amount_krw", Math.round(rawAmount))
    .order("created_at", { ascending: true })
    .limit(30);

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 502 });
  }

  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  const normIncoming = norm(rawDepositor);
  const matched = (candidates || []).find(
    c =>
      norm(String(c.depositor_name || "")) === normIncoming ||
      (c.deposit_code && normIncoming.includes(norm(String(c.deposit_code))))
  );

  if (!matched) {
    return NextResponse.json({
      ok: true,
      matched: false,
      message: "일치하는 대기 입금 신청이 없어 수동 확인 대기 상태로 유지합니다.",
    });
  }

  const { data: rpcRes, error: rpcErr } = await serviceClient.rpc("unidesk_approve_payment_request", {
    p_request_id: matched.id,
    p_approved_by: "webhook:payaction",
    p_admin_note: `자동 입금 확인 (${rawDepositor} / ${Math.round(rawAmount).toLocaleString()}원)`,
    p_override_points: null,
  });

  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    matched: true,
    requestId: matched.id,
    result: rpcRes,
  });
}
