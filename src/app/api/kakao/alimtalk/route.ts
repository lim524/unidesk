import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import {
  getSolapiConfig,
  normalizeKoreanPhone,
  sendSolapiAlimTalkBatch,
} from "@/domains/kakao/solapi-alimtalk";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_alimtalk_status",
    points: 0,
    rateLimit: { max: 30, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const { status } = getSolapiConfig();
  return NextResponse.json(
    {
      ok: true,
      ...status,
      mode: status.configured
        ? status.hasTemplateId
          ? "alimtalk"
          : "sms_fallback"
        : "unconfigured",
    },
    { headers: guard.rateLimitHeaders }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "kakao_alimtalk_send",
    points: 0,
    rateLimit: { max: 10, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: {
    templateId?: string;
    jobs?: Array<{
      id: string;
      studentName?: string;
      recipientName?: string;
      recipientPhone?: string;
      messageText: string;
    }>;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청 형식입니다." }, { status: 400 });
  }

  const jobs = Array.isArray(body.jobs) ? body.jobs : [];
  if (jobs.length === 0) {
    return NextResponse.json({ error: "발송할 알림톡 항목이 없습니다." }, { status: 400 });
  }
  if (jobs.length > 100) {
    return NextResponse.json({ error: "1회 최대 100건까지 발송할 수 있습니다." }, { status: 400 });
  }

  const cfg = getSolapiConfig();
  if (!cfg.status.configured) {
    return NextResponse.json(
      {
        error:
          "공식 카카오 알림톡(Solapi)이 아직 연결되지 않았습니다. 환경변수(SOLAPI_API_KEY, SOLAPI_API_SECRET, SOLAPI_SENDER_PHONE, SOLAPI_PF_ID)를 설정하면 PC 앱 없이도 바로 발송됩니다.",
        code: "SOLAPI_NOT_CONFIGURED",
        status: cfg.status,
      },
      { status: 503, headers: guard.rateLimitHeaders }
    );
  }

  const validItems: Array<{ jobId: string; to: string; text: string }> = [];
  const skippedNoPhone: string[] = [];

  for (const job of jobs) {
    const phone = normalizeKoreanPhone(job.recipientPhone);
    if (!phone || phone.length < 10) {
      skippedNoPhone.push(job.studentName || job.recipientName || job.id);
      continue;
    }
    validItems.push({
      jobId: job.id,
      to: phone,
      text: String(job.messageText || "").trim(),
    });
  }

  if (validItems.length === 0) {
    return NextResponse.json(
      {
        error:
          "유효한 학부모 휴대폰 번호(parentPhone)가 등록된 학생이 없습니다. 학생 시트에서 학부모 연락처를 먼저 입력해 주세요.",
        skippedNoPhone,
      },
      { status: 400, headers: guard.rateLimitHeaders }
    );
  }

  const result = await sendSolapiAlimTalkBatch(validItems, body.templateId);
  if (!result.ok && result.sentJobIds.length === 0) {
    return NextResponse.json(
      {
        error: result.error || "알림톡 발송에 실패했습니다.",
        failed: result.failed,
        skippedNoPhone,
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      sentJobIds: result.sentJobIds,
      failed: result.failed,
      skippedNoPhone,
      groupId: result.groupId,
      channel: cfg.status.hasTemplateId ? "alimtalk" : "sms",
    },
    { headers: guard.rateLimitHeaders }
  );
}
