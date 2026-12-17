import { getSupabaseBrowserClient } from "@/core/supabase/client";

/**
 * Drop-in wrapper around `fetch` that automatically injects the current
 * Supabase session's `Authorization: Bearer <access_token>` header.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const supabase = getSupabaseBrowserClient();

  if (supabase && !headers.has("Authorization")) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.set("Authorization", `Bearer ${session.access_token}`);
      }
    } catch {
      // Proceed without token; server guard will return 401 if auth is required
    }
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
