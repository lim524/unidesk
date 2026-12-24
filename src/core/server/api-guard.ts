import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkMemoryRateLimit, extractClientIp } from "./rate-limit";

export interface ApiGuardOptions {
  action: string;
  points?: number;
  rateLimit?: {
    max: number;
    windowSeconds: number;
  };
  requireAcademy?: boolean;
}

export interface ApiGuardSuccess {
  ok: true;
  mode: "authenticated" | "local_dev";
  userId: string;
  academyId: string | null;
  pointsBalance?: number;
  pointsChargedVia?: "cosmath" | "unidesk" | "none";
  rateLimitHeaders: Record<string, string>;
}

export interface ApiGuardFailure {
  ok: false;
  response: NextResponse;
}

export type ApiGuardResult = ApiGuardSuccess | ApiGuardFailure;

function getSupabaseServerEnv() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/rest\/v1\/?$/, "");
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  return { url, anonKey, configured: Boolean(url && anonKey) };
}

function makeRateHeaders(limit: number, remaining: number, retryAfterSeconds = 0): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(remaining),
  };
  if (retryAfterSeconds > 0) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }
  return headers;
}

/**
 * Unified P0 server-side security gate for all UNIDESK API routes:
 * 1) Fail-closed in production if Supabase Auth is not configured (unless UNIDESK_ALLOW_DEMO_API=true).
 * 2) Verifies Supabase Bearer JWT (`auth.getUser`).
 * 3) Enforces academy membership & DB AI point policy (`cosmath_consume_ai_points`) when present.
 * 4) Enforces per-user (or per-IP in local dev) sliding-window rate limits + optional DB rate-limit RPC.
 */
export async function requireApiAccess(
  req: NextRequest,
  options: ApiGuardOptions
): Promise<ApiGuardResult> {
  const { action, points = 0, requireAcademy = true } = options;
  const maxReqs = options.rateLimit?.max ?? 20;
  const windowSec = options.rateLimit?.windowSeconds ?? 60;
  const ip = extractClientIp(req.headers);

  const env = getSupabaseServerEnv();
  const isProd = process.env.NODE_ENV === "production";
  const allowDemoApi = process.env.UNIDESK_ALLOW_DEMO_API === "true";

  // 1. Supabase not configured
  if (!env.configured) {
    if (isProd && !allowDemoApi) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              "서버 인증(Supabase)이 설정되지 않아 API 요청이 차단되었습니다. 배포 환경변수(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY)를 설정해 주세요.",
            code: "AUTH_NOT_CONFIGURED",
          },
          { status: 503 }
        ),
      };
    }

    // Local development (or explicit demo mode): still enforce IP rate limiting
    const rl = checkMemoryRateLimit(`dev:${action}:${ip}`, maxReqs, windowSec * 1000);
    const rateLimitHeaders = makeRateHeaders(rl.limit, rl.remaining, rl.retryAfterSeconds);
    if (!rl.allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `요청이 너무 많습니다. ${rl.retryAfterSeconds}초 후 다시 시도해 주세요.`,
            code: "RATE_LIMITED",
          },
          { status: 429, headers: rateLimitHeaders }
        ),
      };
    }

    return {
      ok: true,
      mode: "local_dev",
      userId: `dev:${ip}`,
      academyId: null,
      rateLimitHeaders,
    };
  }

  // 2. Extract and verify Supabase Bearer JWT
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "로그인이 필요합니다. 워크스페이스에서 로그인한 뒤 다시 시도해 주세요.", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }

  const client = createClient(env.url, env.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser(token);

  if (authError || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "로그인 세션이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.", code: "INVALID_SESSION" },
        { status: 401 }
      ),
    };
  }

  // 3. Per-user sliding-window rate limit (fast memory check + optional DB RPC check)
  const memRl = checkMemoryRateLimit(`user:${user.id}:${action}`, maxReqs, windowSec * 1000);
  const rateLimitHeaders = makeRateHeaders(memRl.limit, memRl.remaining, memRl.retryAfterSeconds);
  if (!memRl.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `짧은 시간에 요청이 집중되었습니다. ${memRl.retryAfterSeconds}초 후 다시 시도해 주세요.`,
          code: "RATE_LIMITED",
        },
        { status: 429, headers: rateLimitHeaders }
      ),
    };
  }

  // Optional distributed DB rate limit (gracefully skipped if P0 migration hasn't been applied yet)
  const dbRl = await client
    .rpc("unidesk_check_rate_limit", {
      p_action: action,
      p_limit: maxReqs,
      p_window_seconds: windowSec,
    })
    .then(
      res => res,
      () => ({ data: null, error: null })
    );

  if (dbRl.data && typeof dbRl.data === "object" && (dbRl.data as { allowed?: boolean }).allowed === false) {
    const retryAfter = Number((dbRl.data as { retry_after?: number }).retry_after || windowSec);
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `분당 요청 한도(${maxReqs}회)를 초과했습니다. ${retryAfter}초 후 다시 시도해 주세요.`,
          code: "RATE_LIMITED",
        },
        { status: 429, headers: makeRateHeaders(maxReqs, 0, retryAfter) }
      ),
    };
  }

  // 4. Academy membership verification (compatible with cosmath_academy_members)
  let academyId: string | null = null;
  if (requireAcademy) {
    const membership = await client
      .from("cosmath_academy_members")
      .select("academy_id")
      .eq("user_id", user.id)
      .maybeSingle();

    // If cosmath_academy_members exists and user has no membership, block access
    if (membership.error) {
      const missingTable =
        membership.error.code === "42P01" || /does not exist|schema cache/i.test(membership.error.message || "");
      if (!missingTable) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: "학원 소속 정보를 확인하지 못했습니다.", code: "ACADEMY_CHECK_FAILED" },
            { status: 403 }
          ),
        };
      }
    } else if (!membership.data?.academy_id) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "학원 가입 및 승인 후 AI 기능을 사용할 수 있습니다.", code: "ACADEMY_REQUIRED" },
          { status: 403 }
        ),
      };
    } else {
      academyId = membership.data.academy_id as string;
    }
  }

  // 5. Server-side AI point consumption (tries cosmath_consume_ai_points, falls back to unidesk_consume_points)
  let pointsBalance: number | undefined;
  let pointsChargedVia: "cosmath" | "unidesk" | "none" = "none";
  if (points > 0) {
    const pointRes = await client
      .rpc("cosmath_consume_ai_points", { p_action: action, p_points: points })
      .then(
        res => res,
        () => ({ data: null, error: { code: "42883", message: "rpc_missing" } })
      );

    const cosmathMissing =
      pointRes.error &&
      (pointRes.error.code === "42883" ||
        pointRes.error.code === "PGRST202" ||
        /could not find the function|does not exist/i.test(pointRes.error.message || ""));

    if (pointRes.error && !cosmathMissing) {
      const code = pointRes.error.code;
      if (code === "PT402") {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: pointRes.error.message || "보유 AI 포인트가 부족합니다. 설정에서 포인트를 충전해 주세요.",
              code: "INSUFFICIENT_POINTS",
            },
            { status: 402, headers: rateLimitHeaders }
          ),
        };
      }
      if (code === "PT403") {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: pointRes.error.message || "현재 학원의 AI 기능 사용이 제한되어 있습니다.",
              code: "AI_ACCESS_BLOCKED",
            },
            { status: 403, headers: rateLimitHeaders }
          ),
        };
      }
    } else if (!pointRes.error && pointRes.data && typeof pointRes.data === "object") {
      const bal = (pointRes.data as { balance?: unknown }).balance;
      if (typeof bal === "number") {
        pointsBalance = bal;
        pointsChargedVia = "cosmath";
      }
    } else if (cosmathMissing) {
      // Fallback to standalone UNIDESK wallet RPC
      const uRes = await client
        .rpc("unidesk_consume_points", { p_action: action, p_points: points, p_memo: action })
        .then(
          res => res,
          () => ({ data: null, error: null })
        );
      if (uRes.error) {
        if (uRes.error.code === "PT402") {
          return {
            ok: false,
            response: NextResponse.json(
              {
                error: uRes.error.message || "보유 AI 포인트가 부족합니다. 설정에서 포인트를 충전해 주세요.",
                code: "INSUFFICIENT_POINTS",
              },
              { status: 402, headers: rateLimitHeaders }
            ),
          };
        }
      } else if (uRes.data && typeof uRes.data === "object") {
        const bal = (uRes.data as { balance?: unknown }).balance;
        if (typeof bal === "number") {
          pointsBalance = bal;
          pointsChargedVia = "unidesk";
        }
      }
    }
  }

  return {
    ok: true,
    mode: "authenticated",
    userId: user.id,
    academyId,
    pointsBalance,
    pointsChargedVia,
    rateLimitHeaders,
  };
}

/**
 * Automatically refunds deducted points when an upstream AI generation fails.
 */
export async function refundApiPoints(
  req: NextRequest,
  guard: ApiGuardSuccess,
  action: string,
  points: number,
  reason = "AI 생성 실패 자동 환불"
): Promise<number | undefined> {
  if (guard.mode !== "authenticated" || points <= 0) return guard.pointsBalance;
  const env = getSupabaseServerEnv();
  if (!env.configured) return guard.pointsBalance;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return guard.pointsBalance;

  const client = createClient(env.url, env.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const res = await client
    .rpc("unidesk_refund_points", { p_action: action, p_points: points, p_memo: reason })
    .then(
      r => r,
      () => ({ data: null, error: null })
    );
  const bal = (res.data as { balance?: unknown } | null)?.balance;
  return typeof bal === "number" ? bal : guard.pointsBalance;
}
