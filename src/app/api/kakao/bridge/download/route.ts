import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import { createSupabaseUserServerClient } from "@/core/supabase/server";
import { buildDesktopBridgeZip } from "@/domains/kakao/bridge-desktop-bundle";

export const dynamic = "force-dynamic";

/**
 * Generates and streams a personalized Windows KakaoTalk Auto-Sender Desktop App (.zip)
 * pre-configured with the signed-in user's UNIDESK server origin and personal device token.
 */
export async function GET(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_bridge_download",
    points: 0,
    rateLimit: { max: 15, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "") || "https";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  const serverUrl = `${proto}://${host}`;

  let deviceToken = (url.searchParams.get("token") || "").trim();
  let academyName = (url.searchParams.get("academy") || "유니데스크").trim();

  if (guard.mode === "authenticated") {
    const supabase = createSupabaseUserServerClient(req);
    if (supabase) {
      const { data: ws } = await supabase
        .from("unidesk_workspaces")
        .select("device_token, academy_name")
        .eq("owner_id", guard.userId)
        .maybeSingle();

      if (ws?.device_token) {
        deviceToken = String(ws.device_token);
      }
      if (ws?.academy_name) {
        academyName = String(ws.academy_name);
      }
    }
  }

  const zipBytes = await buildDesktopBridgeZip({
    serverUrl,
    deviceToken,
    academyName,
  });

  const body = new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" });
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="unidesk-kakao-bridge-win.zip"',
      "Cache-Control": "no-store",
      ...guard.rateLimitHeaders,
    },
  });
}
