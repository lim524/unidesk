import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAnonServerClient } from "@/core/supabase/server";
import { checkMemoryRateLimit } from "@/core/server/rate-limit";

export const dynamic = "force-dynamic";

interface AgentRequestBody {
  action: "heartbeat" | "claim" | "complete";
  hostname?: string;
  version?: string;
  limit?: number;
  job_id?: string;
  success?: boolean;
  error?: string;
}

/**
 * Device-Token authenticated endpoint for the downloadable Windows KakaoTalk Auto-Sender App.
 * Authenticates solely via X-Unidesk-Device-Token against SECURITY DEFINER Supabase RPCs.
 */
export async function POST(req: NextRequest) {
  const deviceToken = (req.headers.get("x-unidesk-device-token") || "").trim();
  if (!deviceToken || deviceToken.length < 16) {
    return NextResponse.json(
      { ok: false, error: "유효한 디바이스 페어링 토큰(X-Unidesk-Device-Token)이 필요합니다." },
      { status: 401 }
    );
  }

  const rl = checkMemoryRateLimit(`bridge-agent:${deviceToken.slice(0, 20)}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: AgentRequestBody;
  try {
    body = (await req.json()) as AgentRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "올바른 JSON 본문이 필요합니다." }, { status: 400 });
  }

  const supabase = createSupabaseAnonServerClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "서버에 Supabase가 설정되어 있지 않습니다." },
      { status: 503 }
    );
  }

  if (body.action === "heartbeat") {
    const { data, error } = await supabase.rpc("unidesk_bridge_heartbeat", {
      p_device_token: deviceToken,
      p_hostname: body.hostname || null,
      p_version: body.version || null,
    });
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    const payload = (data || {}) as { ok?: boolean; error?: string };
    if (!payload.ok) {
      return NextResponse.json(
        { ok: false, error: payload.error || "등록되지 않은 디바이스 토큰입니다." },
        { status: 401 }
      );
    }
    return NextResponse.json(payload);
  }

  if (body.action === "claim") {
    const { data, error } = await supabase.rpc("unidesk_bridge_claim_jobs", {
      p_device_token: deviceToken,
      p_limit: Math.min(20, Math.max(1, Number(body.limit) || 5)),
    });
    if (error) {
      return NextResponse.json({ ok: false, error: error.message, jobs: [] }, { status: 500 });
    }
    const payload = (data || {}) as { ok?: boolean; error?: string; jobs?: unknown[] };
    if (!payload.ok) {
      return NextResponse.json(
        { ok: false, error: payload.error || "등록되지 않은 디바이스 토큰입니다.", jobs: [] },
        { status: 401 }
      );
    }
    return NextResponse.json(payload);
  }

  if (body.action === "complete") {
    if (!body.job_id) {
      return NextResponse.json({ ok: false, error: "job_id가 필요합니다." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("unidesk_bridge_complete_job", {
      p_device_token: deviceToken,
      p_job_id: body.job_id,
      p_success: Boolean(body.success),
      p_error: body.error || null,
    });
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    const payload = (data || {}) as { ok?: boolean; error?: string };
    if (!payload.ok) {
      return NextResponse.json({ ok: false, error: payload.error || "업데이트 실패" }, { status: 400 });
    }
    return NextResponse.json(payload);
  }

  return NextResponse.json({ ok: false, error: "지원하지 않는 action입니다." }, { status: 400 });
}
