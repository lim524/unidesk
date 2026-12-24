import crypto from "crypto";

export interface SolapiConfigStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  hasSenderPhone: boolean;
  hasPfId: boolean;
  hasTemplateId: boolean;
}

export function getSolapiConfig() {
  const apiKey = (process.env.SOLAPI_API_KEY || "").trim();
  const apiSecret = (process.env.SOLAPI_API_SECRET || "").trim();
  const senderPhone = (process.env.SOLAPI_SENDER_PHONE || "").replace(/[^0-9]/g, "");
  const pfId = (process.env.SOLAPI_PF_ID || process.env.SOLAPI_PFID || "").trim();
  const templateId = (
    process.env.SOLAPI_TEMPLATE_ID ||
    process.env.SOLAPI_REPORT_TEMPLATE_ID ||
    ""
  ).trim();

  const status: SolapiConfigStatus = {
    configured: Boolean(apiKey && apiSecret && senderPhone && pfId),
    hasApiKey: Boolean(apiKey),
    hasApiSecret: Boolean(apiSecret),
    hasSenderPhone: Boolean(senderPhone),
    hasPfId: Boolean(pfId),
    hasTemplateId: Boolean(templateId),
  };

  return { apiKey, apiSecret, senderPhone, pfId, templateId, status };
}

export function normalizeKoreanPhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("82") && digits.length >= 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function buildSolapiAuthHeader(apiKey: string, apiSecret: string): string {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto
    .createHmac("sha256", apiSecret)
    .update(date + salt)
    .digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

export interface AlimTalkRecipientItem {
  jobId: string;
  to: string;
  text: string;
  variables?: Record<string, string>;
}

export interface AlimTalkSendResult {
  ok: boolean;
  sentJobIds: string[];
  failed: Array<{ jobId: string; reason: string }>;
  groupId?: string;
  error?: string;
}

export async function sendSolapiAlimTalkBatch(
  items: AlimTalkRecipientItem[],
  overrideTemplateId?: string
): Promise<AlimTalkSendResult> {
  const cfg = getSolapiConfig();
  if (!cfg.status.configured) {
    return {
      ok: false,
      sentJobIds: [],
      failed: items.map(i => ({ jobId: i.jobId, reason: "SOLAPI_NOT_CONFIGURED" })),
      error:
        "공식 카카오 알림톡(Solapi) 환경변수가 설정되지 않았습니다. SOLAPI_API_KEY, SOLAPI_API_SECRET, SOLAPI_SENDER_PHONE, SOLAPI_PF_ID를 등록해 주세요.",
    };
  }

  const templateId = (overrideTemplateId || cfg.templateId || "").trim();
  const messages = items.map(item => ({
    to: normalizeKoreanPhone(item.to),
    from: cfg.senderPhone,
    text: item.text,
    ...(templateId
      ? {
          type: "ATA" as const,
          kakaoOptions: {
            pfId: cfg.pfId,
            templateId,
            disableSms: false,
            ...(item.variables ? { variables: item.variables } : {}),
          },
        }
      : {
          // If Kakao template ID is not yet approved, gracefully send as LMS/SMS via Solapi
          type: item.text.length > 45 ? ("LMS" as const) : ("SMS" as const),
        }),
  }));

  try {
    const res = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: buildSolapiAuthHeader(cfg.apiKey, cfg.apiSecret),
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ messages }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      groupInfo?: { groupId?: string };
      failedMessageList?: Array<{ to?: string; statusMessage?: string }>;
      errorMessage?: string;
      message?: string;
    };

    if (!res.ok) {
      const reason = data.errorMessage || data.message || `Solapi HTTP ${res.status}`;
      return {
        ok: false,
        sentJobIds: [],
        failed: items.map(i => ({ jobId: i.jobId, reason })),
        error: reason,
      };
    }

    const failedPhones = new Map<string, string>();
    for (const f of data.failedMessageList || []) {
      if (f.to) failedPhones.set(normalizeKoreanPhone(f.to), f.statusMessage || "발송 실패");
    }

    const sentJobIds: string[] = [];
    const failed: Array<{ jobId: string; reason: string }> = [];
    for (const item of items) {
      const norm = normalizeKoreanPhone(item.to);
      const err = failedPhones.get(norm);
      if (err) failed.push({ jobId: item.jobId, reason: err });
      else sentJobIds.push(item.jobId);
    }

    return {
      ok: sentJobIds.length > 0,
      sentJobIds,
      failed,
      groupId: data.groupInfo?.groupId,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Solapi 네트워크 오류";
    return {
      ok: false,
      sentJobIds: [],
      failed: items.map(i => ({ jobId: i.jobId, reason })),
      error: reason,
    };
  }
}
