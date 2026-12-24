import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import {
  createSupabaseAdminServerClient,
  createSupabaseUserServerClient,
} from "@/core/supabase/server";
import { isAdminEmail } from "@/domains/billing/plans";

async function requireAdmin(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "admin_payments",
    points: 0,
    requireAcademy: false,
    rateLimit: { max: 40, windowSeconds: 60 },
  });
  if (!guard.ok) return { ok: false as const, response: guard.response };

  if (guard.mode !== "authenticated") {
    return {
      ok: true as const,
      mode: "local_dev" as const,
      adminEmail: "local-admin@dev",
      rateLimitHeaders: guard.rateLimitHeaders,
    };
  }

  const userClient = createSupabaseUserServerClient(req);
  const userRes = userClient ? await userClient.auth.getUser() : { data: { user: null } };
  const email = userRes.data.user?.email || "";

  if (!isAdminEmail(email)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "관리자 권한이 없습니다. 환경변수 UNIDESK_ADMIN_EMAILS에 관리자 이메일을 등록해 주세요.",
          code: "FORBIDDEN",
        },
        { status: 403, headers: guard.rateLimitHeaders }
      ),
    };
  }

  return {
    ok: true as const,
    mode: "authenticated" as const,
    adminEmail: email,
    rateLimitHeaders: guard.rateLimitHeaders,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.response;

  const statusFilter = req.nextUrl.searchParams.get("status") || "all";

  if (admin.mode !== "authenticated") {
    return NextResponse.json(
      {
        mode: "local_dev",
        adminEmail: admin.adminEmail,
        serviceKeyConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
        requests: [],
      },
      { headers: admin.rateLimitHeaders }
    );
  }

  const serviceClient = createSupabaseAdminServerClient();
  if (!serviceClient) {
    return NextResponse.json(
      {
        error:
          "서버에 SUPABASE_SERVICE_ROLE_KEY가 설정되어 있지 않습니다. .env.local 또는 Vercel 환경변수에 추가해 주세요.",
        code: "SERVICE_KEY_MISSING",
      },
      { status: 503, headers: admin.rateLimitHeaders }
    );
  }

  let query = serviceClient
    .from("unidesk_payment_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      {
        error:
          error.code === "42P01"
            ? "마이그레이션(202612240001_unidesk_p0_p1_billing_and_storage.sql)을 먼저 실행해 주세요."
            : error.message,
      },
      { status: 502, headers: admin.rateLimitHeaders }
    );
  }

  return NextResponse.json(
    {
      mode: "authenticated",
      adminEmail: admin.adminEmail,
      serviceKeyConfigured: true,
      requests: Array.isArray(data) ? data : [],
    },
    { headers: admin.rateLimitHeaders }
  );
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.response;

  let body: {
    requestId?: string;
    decision?: "approve" | "reject";
    adminNote?: string;
    overridePoints?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "올바른 요청 형식이 필요합니다." }, { status: 400 });
  }

  if (!body.requestId || !["approve", "reject"].includes(body.decision || "")) {
    return NextResponse.json({ error: "requestId와 decision(approve|reject)이 필요합니다." }, { status: 400 });
  }

  if (admin.mode !== "authenticated") {
    return NextResponse.json({ ok: true, localOnly: true });
  }

  const serviceClient = createSupabaseAdminServerClient();
  if (!serviceClient) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY가 필요합니다." },
      { status: 503, headers: admin.rateLimitHeaders }
    );
  }

  if (body.decision === "reject") {
    const { data, error } = await serviceClient
      .from("unidesk_payment_requests")
      .update({
        status: "rejected",
        admin_note: String(body.adminNote || "입금 미확인으로 반려").slice(0, 200),
        approved_by: admin.adminEmail,
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.requestId)
      .in("status", ["pending", "notified"])
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 502, headers: admin.rateLimitHeaders });
    }
    return NextResponse.json({ ok: true, request: data }, { headers: admin.rateLimitHeaders });
  }

  // Atomic approve + credit points via SECURITY DEFINER RPC
  const { data: rpcRes, error: rpcErr } = await serviceClient.rpc("unidesk_approve_payment_request", {
    p_request_id: body.requestId,
    p_approved_by: admin.adminEmail,
    p_admin_note: String(body.adminNote || "").slice(0, 200),
    p_override_points:
      typeof body.overridePoints === "number" && Number.isFinite(body.overridePoints) && body.overridePoints >= 0
        ? Math.floor(body.overridePoints)
        : null,
  });

  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 502, headers: admin.rateLimitHeaders });
  }

  const result = rpcRes as { ok?: boolean; error?: string; balance?: number; points_granted?: number } | null;
  if (!result?.ok) {
    return NextResponse.json(
      { error: `승인 실패: ${result?.error || "알 수 없는 오류"}` },
      { status: 409, headers: admin.rateLimitHeaders }
    );
  }

  return NextResponse.json({ ok: true, result }, { headers: admin.rateLimitHeaders });
}
