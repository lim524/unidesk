import { authFetch } from "@/core/auth/auth-fetch";

export async function downloadKakaoBridgeBundle(opts: {
  deviceToken?: string;
  academyName?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (opts.deviceToken) params.set("token", opts.deviceToken);
    if (opts.academyName) params.set("academy", opts.academyName);

    const res = await authFetch(`/api/kakao/bridge/download?${params.toString()}`);
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: errJson.error || `다운로드 실패 (HTTP ${res.status})` };
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "unidesk-kakao-bridge-win.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "다운로드 중 오류가 발생했습니다.",
    };
  }
}
