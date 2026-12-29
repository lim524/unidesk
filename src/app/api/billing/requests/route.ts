import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import { createSupabaseUserServerClient } from "@/core/supabase/server";
import { getBillingProduct, getPublicBankInfo } from "@/domains/billing/plans";

async function sendPaymentAlert(text: string) {
  const url = process.env.PAYMENT_ALERT_WEBHOOK_URL?.trim();
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ content: text, text }),
    });
  } catch {
    // non-fatal alert failure
  }
}

export async function GET(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "billing_status",
    points: 0,
    requireAcademy: false,
    rateLimit: { max: 40, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const bank = getPublicBankInfo();

  if (guard.mode !== "authenticated") {
    return NextResponse.json(
      {
        mode: "local_dev",
        bank,
        wallet: { balance: 1250, plan_code: "free", plan_expires_at: null },
        requests: [],
        ledger: [],
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const supabase = createSupabaseUserServerClient(req);
  if (!supabase) {
    return NextResponse.json({ error: "Supabase 연결에 실패했습니다." }, { status: 503 });
  }

  const [walletRes, reqRes, ledgerRes] = await Promise.all([
    supabase.rpc("unidesk_get_my_points").then(
      r => r,
      () => ({ data: null, error: null })
    ),
    supabase
      .from("unidesk_payment_requests")
      .select("*")
      .eq("owner_id", guard.userId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("unidesk_point_ledger")
      .select("*")
      .eq("owner_id", guard.userId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const missingTable =
    reqRes.error &&
    (reqRes.error.code === "42P01" || /does not exist|schema cache/i.test(reqRes.error.message || ""));

  return NextResponse.json(
    {
      mode: "authenticated",
      migrationNeeded: Boolean(missingTable),
      bank,
      wallet:
        walletRes.data && typeof walletRes.data === "object" && (walletRes.data as { ok?: boolean }).ok
          ? walletRes.data
          : { balance: guard.pointsBalance ?? 0, plan_code: "free", plan_expires_at: null },
      requests: Array.isArray(reqRes.data) ? reqRes.data : [],
      ledger: Array.isArray(ledgerRes.data) ? ledgerRes.data : [],
    },
    { headers: guard.rateLimitHeaders }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "billing_request_create",
    points: 0,
    requireAcademy: false,
    rateLimit: { max: 10, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: {
    planCode?: string;
    depositorName?: string;
    academyName?: string;
    receiptType?: "none" | "tax_invoice" | "cash_receipt";
    businessNumber?: string;
    businessName?: string;
    receiptEmail?: string;
    receiptPhone?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "올바른 요청 형식이 필요합니다." }, { status: 400 });
  }

  const product = getBillingProduct(String(body.planCode || ""));
  if (!product) {
    return NextResponse.json({ error: "유효하지 않은 요금제/충전팩입니다." }, { status: 400 });
  }

  const depositorName = String(body.depositorName || "").trim().slice(0, 40);
  if (depositorName.length < 2) {
    return NextResponse.json({ error: "입금자명을 2글자 이상 입력해 주세요." }, { status: 400 });
  }

  const depositCode = `UD${String(Math.floor(1000 + Math.random() * 9000))}`;
  const receiptType =
    body.receiptType === "tax_invoice" || body.receiptType === "cash_receipt"
      ? body.receiptType
      : "none";

  if (guard.mode !== "authenticated") {
    return NextResponse.json(
      {
        request: {
          id: `local-${crypto.randomUUID().slice(0, 8)}`,
          owner_id: guard.userId,
          owner_email: "local@dev",
          academy_name: body.academyName || "로컬 테스트 학원",
          plan_code: product.code,
          plan_name: product.name,
          is_subscription: product.kind === "subscription",
          amount_krw: product.priceTotalKrw,
          points_granted: product.points,
          depositor_name: depositorName,
          deposit_code: depositCode,
          receipt_type: receiptType,
          business_number: String(body.businessNumber || "").trim().slice(0, 30),
          business_name: String(body.businessName || "").trim().slice(0, 60),
          receipt_email: String(body.receiptEmail || "").trim().slice(0, 80),
          receipt_phone: String(body.receiptPhone || "").trim().slice(0, 30),
          status: "pending",
          admin_note: "",
          created_at: new Date().toISOString(),
        },
        bank: getPublicBankInfo(),
        localOnly: true,
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const supabase = createSupabaseUserServerClient(req);
  if (!supabase) {
    return NextResponse.json({ error: "Supabase 연결 오류" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const insertPayload = {
    owner_id: guard.userId,
    owner_email: user?.email || "",
    academy_id: guard.academyId,
    academy_name: String(body.academyName || "").trim().slice(0, 80),
    plan_code: product.code,
    plan_name: product.name,
    is_subscription: product.kind === "subscription",
    amount_krw: product.priceTotalKrw,
    points_granted: product.points,
    depositor_name: depositorName,
    deposit_code: depositCode,
    receipt_type: receiptType,
    business_number: String(body.businessNumber || "").trim().slice(0, 30),
    business_name: String(body.businessName || "").trim().slice(0, 60),
    receipt_email: String(body.receiptEmail || "").trim().slice(0, 80),
    receipt_phone: String(body.receiptPhone || "").trim().slice(0, 30),
    status: "pending",
  };

  const { data, error } = await supabase
    .from("unidesk_payment_requests")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      {
        error:
          error.code === "42P01"
            ? "결제 테이블 마이그레이션(202612240001)을 Supabase SQL Editor에서 먼저 실행해 주세요."
            : `입금 신청 저장에 실패했습니다: ${error.message}`,
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }

  await sendPaymentAlert(
    `[UNIDESK 입금 신청] ${product.name} / ${product.priceTotalKrw.toLocaleString()}원 (${product.points}P)\n입금자명: ${depositorName} (코드: ${depositCode})\n학원: ${insertPayload.academy_name || "-"} (${insertPayload.owner_email})`
  );

  return NextResponse.json(
    { request: data, bank: getPublicBankInfo() },
    { headers: guard.rateLimitHeaders }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "billing_request_update",
    points: 0,
    requireAcademy: false,
    rateLimit: { max: 20, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: { id?: string; requestId?: string; status?: "notified" | "canceled" };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "올바른 요청이 필요합니다." }, { status: 400 });
  }

  const targetId = body.id || body.requestId;
  if (!targetId || !["notified", "canceled"].includes(body.status || "")) {
    return NextResponse.json({ error: "요청 ID와 변경 상태가 필요합니다." }, { status: 400 });
  }

  if (guard.mode !== "authenticated") {
    return NextResponse.json({ ok: true, id: targetId, status: body.status });
  }

  const supabase = createSupabaseUserServerClient(req);
  if (!supabase) return NextResponse.json({ error: "Supabase 연결 오류" }, { status: 503 });

  const { data, error } = await supabase
    .from("unidesk_payment_requests")
    .update({ status: body.status, updated_at: new Date().toISOString() })
    .eq("id", targetId)
    .eq("owner_id", guard.userId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }

  if (body.status === "notified" && data) {
    await sendPaymentAlert(
      `[UNIDESK 입금 완료 알림] ${data.depositor_name}님이 ${Number(data.amount_krw).toLocaleString()}원 입금 완료를 알렸습니다. /admin에서 확인 후 승인해 주세요.`
    );
  }

  return NextResponse.json({ ok: true, request: data }, { headers: guard.rateLimitHeaders });
}
