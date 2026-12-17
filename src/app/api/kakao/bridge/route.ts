import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";

const LOCAL_BRIDGE_URL = process.env.KAKAO_LOCAL_BRIDGE_URL || "http://127.0.0.1:5005";

async function pingLocalBridge(): Promise<boolean> {
  try {
    const res = await fetch(`${LOCAL_BRIDGE_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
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
    rateLimit: { max: 30, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const mode = process.env.KAKAO_BRIDGE_MODE || "queue_pull";
  const localAlive = await pingLocalBridge();
  return NextResponse.json(
    {
      ok: true,
      mode,
      localBridgeAlive: localAlive,
      queueReady: true,
      message: localAlive
        ? "로컬 PC 카카오톡 브리지(5005)와 실시간 연결되어 있습니다."
        : "DB 발송 큐(Queue Pull) 모드로 대기 중입니다. PC 데스크톱 앱 실행 시 승인된 잡이 자동 발송됩니다.",
    },
    { headers: guard.rateLimitHeaders }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_bridge_dispatch",
    points: 0,
    rateLimit: { max: 20, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;
  const body = (await req.json().catch(() => ({}))) as {
    action?: "dispatch" | "heartbeat" | "claim" | "complete";
    mode?: "queue_pull" | "local_push";
    jobs?: Array<{ id: string; recipientName: string; messageText: string }>;
  };

  const mode = body.mode || (process.env.KAKAO_BRIDGE_MODE as "queue_pull" | "local_push") || "queue_pull";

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
        return NextResponse.json({ ...data, mode: "local_push" }, { status: res.status });
      } catch {
        // fallback to queue response
      }
    }
  }

  return NextResponse.json({
    ok: true,
    mode,
    queuedCount: Array.isArray(body.jobs) ? body.jobs.length : 0,
    dispatchedAt: new Date().toISOString(),
  });
}
