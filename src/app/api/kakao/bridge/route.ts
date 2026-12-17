import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import { createSupabaseUserServerClient } from "@/core/supabase/server";

const LOCAL_BRIDGE_URL = process.env.KAKAO_LOCAL_BRIDGE_URL || "http://127.0.0.1:5005";

async function pingLocalBridge(): Promise<boolean> {
  try {
    const res = await fetch(`${LOCAL_BRIDGE_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_bridge_ping",
    points: 0,
    rateLimit: { max: 40, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const mode = process.env.KAKAO_BRIDGE_MODE || "queue_pull";
  let bridgeOnline = false;
  let bridgeHostname: string | null = null;
  let bridgeVersion: string | null = null;
  let bridgeLastSeenAt: string | null = null;
  let deviceToken: string | null = null;
  let pendingCount = 0;
  let sentTodayCount = 0;
  let cloudReady = false;

  if (guard.mode === "authenticated") {
    const supabase = createSupabaseUserServerClient(req);
    if (supabase) {
      const { data: ws, error: wsErr } = await supabase
        .from("unidesk_workspaces")
        .select("device_token, bridge_last_seen_at, bridge_hostname, bridge_version")
        .eq("owner_id", guard.userId)
        .maybeSingle();

      if (!wsErr && ws) {
        cloudReady = true;
        deviceToken = ws.device_token || null;
        bridgeLastSeenAt = ws.bridge_last_seen_at || null;
        bridgeHostname = ws.bridge_hostname || null;
        bridgeVersion = ws.bridge_version || null;
        if (bridgeLastSeenAt) {
          const ageMs = Date.now() - new Date(bridgeLastSeenAt).getTime();
          bridgeOnline = ageMs >= 0 && ageMs <= 45_000;
        }
      }

      const [pendingRes, sentRes] = await Promise.all([
        supabase
          .from("unidesk_kakao_jobs")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", guard.userId)
          .in("status", ["approved", "sending"]),
        supabase
          .from("unidesk_kakao_jobs")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", guard.userId)
          .eq("status", "sent")
          .gte("sent_at", new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
      ]);
      if (!pendingRes.error && typeof pendingRes.count === "number") {
        pendingCount = pendingRes.count;
      }
      if (!sentRes.error && typeof sentRes.count === "number") {
        sentTodayCount = sentRes.count;
      }
    }
  }

  const localAlive = await pingLocalBridge();
  const message = bridgeOnline
    ? `PC 카톡 발송 앱(${bridgeHostname || "Windows PC"})과 실시간 연결됨 · 대기 ${pendingCount}건 / 오늘 완료 ${sentTodayCount}건`
    : localAlive
      ? "로컬 PC 카카오톡 브리지(127.0.0.1:5005)와 연결되어 있습니다."
      : cloudReady
        ? "Supabase 발송 큐 대기 중 — Windows PC에서 UNIDESK 카톡 발송 앱을 실행하면 자동 전송됩니다."
        : "Supabase 마이그레이션(202612170002)을 실행하면 클라우드 큐와 PC 발송 앱이 실시간 연동됩니다.";

  return NextResponse.json(
    {
      ok: true,
      mode,
      cloudReady,
      bridgeOnline,
      bridgeHostname,
      bridgeVersion,
      bridgeLastSeenAt,
      deviceToken,
      pendingCount,
      sentTodayCount,
      localBridgeAlive: localAlive,
      queueReady: true,
      message,
    },
    { headers: guard.rateLimitHeaders }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_bridge_dispatch",
    points: 0,
    rateLimit: { max: 25, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const body = (await req.json().catch(() => ({}))) as {
    action?: "dispatch" | "regenerate_token";
    mode?: "queue_pull" | "local_push";
    jobs?: Array<{
      id: string;
      batchId?: string;
      studentId?: string;
      studentName?: string;
      recipientName: string;
      templateName?: string;
      messageText: string;
      attachmentPreviewUrl?: string;
    }>;
  };

  // Rotate personal pairing token
  if (body.action === "regenerate_token") {
    if (guard.mode !== "authenticated") {
      return NextResponse.json({
        ok: true,
        deviceToken: `udsk_local_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`,
      });
    }
    const supabase = createSupabaseUserServerClient(req);
    if (!supabase) {
      return NextResponse.json({ ok: false, error: "Supabase 연결 실패" }, { status: 503 });
    }
    const { data, error } = await supabase.rpc("unidesk_regenerate_device_token");
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deviceToken: String(data || "") });
  }

  const mode = body.mode || (process.env.KAKAO_BRIDGE_MODE as "queue_pull" | "local_push") || "queue_pull";
  const jobs = Array.isArray(body.jobs) ? body.jobs : [];

  // 1. Local Push direct mode (optional)
  if (mode === "local_push") {
    const alive = await pingLocalBridge();
    if (alive) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/send-reports`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        });
        const data = await res.json().catch(() => ({ ok: res.ok }));
        return NextResponse.json({ ...data, mode: "local_push", status: "sent" }, { status: res.status });
      } catch {
        // fallback to cloud queue below
      }
    }
  }

  // 2. Cloud DB Queue Pull mode — persist approved jobs to Supabase unidesk_kakao_jobs
  let persistedCount = 0;
  if (guard.mode === "authenticated" && jobs.length > 0) {
    const supabase = createSupabaseUserServerClient(req);
    if (supabase) {
      const rows = jobs.map(j => ({
        id: j.id,
        owner_id: guard.userId,
        batch_id: j.batchId || `batch-${Date.now()}`,
        student_id: j.studentId || null,
        student_name: j.studentName || j.recipientName,
        recipient_name: j.recipientName,
        template_name: j.templateName || "",
        message_text: j.messageText,
        attachment_data_url: j.attachmentPreviewUrl || null,
        status: "approved",
        error_message: null,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase
        .from("unidesk_kakao_jobs")
        .upsert(rows, { onConflict: "id" });

      if (!error) {
        persistedCount = rows.length;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    mode: persistedCount > 0 ? "queue_pull" : mode,
    queuedCount: persistedCount || jobs.length,
    persistedToCloud: persistedCount > 0,
    dispatchedAt: new Date().toISOString(),
  });
}
